import { createHash, generateKeyPairSync, sign } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fetchUpdates, pickScript, readManifest } from "../electron/online";
import { blockVersion, findUpdate, previousInstaller } from "../electron/updater";

const keys = generateKeyPairSync("ed25519"), other = generateKeyPairSync("ed25519");
const key = keys.publicKey.export({ type: "spki", format: "der" }).toString("base64");
const make = (file: string, version: string, body: string) => ({ version, file, size: Buffer.byteLength(body), sha512: createHash("sha512").update(body).digest("hex") });
const files: Record<string, string> = {};
function publish(app: string, script: string, by = keys) {
  for (const k of Object.keys(files)) delete files[k];
  const exe = `TW2-Companion-Setup-${app}.exe`, js = `estratega-${script}.js`;
  files[exe] = `instalador ${app}`; files[js] = `codigo ${script}`;
  const data = JSON.stringify({ app: make(exe, app, files[exe]), estratega: make(js, script, files[js]) });
  files["versions.json"] = JSON.stringify({ data, signature: sign(null, Buffer.from(data), by.privateKey).toString("base64") });
}
let dir = "", asked: string[] = [];
const get = vi.fn((url: string) => {
  const name = new URL(url).pathname.split("/").pop()!; asked.push(name);
  return Promise.resolve(name in files ? new Response(files[name]) : new Response("", { status: 404 }));
});
const options = (base = "https://exemplo.test/tw2/") => ({ base, get, key, appVersion: "0.7.1", scriptVersion: "2.3.0", updatesDir: path.join(dir, "updates"), scriptDir: path.join(dir, "estratega") });
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "tw2-on-")); asked = [];
  fs.mkdirSync(path.join(dir, "app")); fs.writeFileSync(path.join(dir, "app/estratega.json"), '{"version":"2.3.0"}'); fs.writeFileSync(path.join(dir, "app/estratega.js"), "codigo da app");
});
const script = () => pickScript(path.join(dir, "app"), path.join(dir, "estratega"), key);

describe("atualizações pela internet", () => {
  it("descarrega as duas e a aplicação reconhece-as", async () => {
    publish("0.8.0", "2.4.0");
    expect(await fetchUpdates(options())).toEqual({ app: "0.8.0", estratega: "2.4.0" });
    expect((await findUpdate(path.join(dir, "updates"), "0.7.1", key))?.version).toBe("0.8.0");
    expect(script()).toEqual({ version: "2.4.0", code: "codigo 2.4.0" });
  });
  it("mostra o progresso do instalador", async () => {
    publish("0.8.0", "2.3.0"); const seen: string[] = [];
    await fetchUpdates({ ...options(), onProgress: (v, p) => seen.push(`${v} ${p}`) }); expect(seen).toEqual(["0.8.0 100"]);
  });
  it("só a Estratega nova: não descarrega o instalador", async () => {
    publish("0.7.1", "2.4.0"); await fetchUpdates(options());
    expect(asked).toEqual(["versions.json", "estratega-2.4.0.js"]);
  });
  it("não volta a descarregar o instalador que já tem", async () => {
    publish("0.8.0", "2.3.0"); await fetchUpdates(options()); asked = []; await fetchUpdates(options());
    expect(asked).toEqual(["versions.json"]);
  });
  it("recusa assinaturas de outros e versões mais antigas", async () => {
    publish("0.8.0", "2.4.0", other);
    await expect(fetchUpdates(options())).rejects.toThrow("assinatura");
    expect(fs.existsSync(path.join(dir, "updates"))).toBe(false); expect(script().version).toBe("2.3.0");
    publish("0.6.0", "2.2.0"); expect(await fetchUpdates(options())).toEqual({ app: null, estratega: null });
  });
  it("recusa ficheiros trocados, na internet e no computador", async () => {
    publish("0.8.0", "2.4.0"); files["estratega-2.4.0.js"] = "codigo 6.6.6";
    await expect(fetchUpdates(options())).rejects.toThrow("diferente"); expect(script().code).toBe("codigo da app");
    publish("0.7.1", "2.4.0"); await fetchUpdates(options());
    fs.writeFileSync(path.join(dir, "estratega/estratega-2.4.0.js"), "codigo 6.6.6"); expect(script().code).toBe("codigo da app");
  });
  it("guarda a versão atual para voltar atrás, e a que foi recusada não volta", async () => {
    const up = path.join(dir, "updates"); fs.mkdirSync(up);
    for (const v of ["0.6.0", "0.7.1"]) fs.writeFileSync(path.join(up, `TW2-Companion-Setup-${v}.exe`), v);
    publish("0.8.0", "2.4.0"); await fetchUpdates(options());
    expect(fs.readdirSync(up).filter(f => f.endsWith(".exe")).sort()).toEqual(["TW2-Companion-Setup-0.7.1.exe", "TW2-Companion-Setup-0.8.0.exe"]);
    expect(previousInstaller(up, "0.8.0")?.version).toBe("0.7.1"); expect(previousInstaller(up, "0.7.1")).toBeNull();
    blockVersion(up, "0.8.0"); blockVersion(path.join(dir, "estratega"), "2.4.0");
    expect(await findUpdate(up, "0.7.1", key)).toBeNull(); expect(script().version).toBe("2.3.0");
    asked = []; await fetchUpdates(options()); expect(asked).toEqual(["versions.json"]);
    publish("0.8.1", "2.4.1"); expect(await fetchUpdates(options())).toEqual({ app: "0.8.1", estratega: "2.4.1" });
  });
  it("só https, e um manifesto partido não passa", async () => {
    await fetchUpdates(options("http://exemplo.test")); await fetchUpdates(options("")); expect(asked).toEqual([]);
    for (const raw of ["", "{}", "[1]", '{"data":"{}","signature":""}']) expect(readManifest(raw, key)).toBeNull();
  });
});
