import { generateKeyPairSync, sign } from "node:crypto";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { findUpdate, firstAttempt, isNewer, previousInstaller, runInstaller, verifyInstaller } from "../electron/updater";

const keys = generateKeyPairSync("ed25519");
const key = keys.publicKey.export({ type: "spki", format: "der" }).toString("base64");
const pem = path.join(os.tmpdir(), `tw2-up-${process.pid}.pem`);
fs.writeFileSync(pem, keys.privateKey.export({ type: "pkcs8", format: "pem" }));

let dir = "";
beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), "tw2-up-")); });
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));
const publish = (version: string) => {
  const exe = path.join(dir, "origem.bin");
  fs.writeFileSync(exe, `instalador ${version}`);
  execFileSync(process.execPath, ["scripts/publish-local.mjs", exe, version, path.join(dir, "updates"), pem]);
  return path.join(dir, "updates");
};
const signLatest = (updates: string, body: object, by = keys) => {
  const data = JSON.stringify(body);
  fs.writeFileSync(path.join(updates, "latest.json"), JSON.stringify({ data, signature: sign(null, Buffer.from(data), by.privateKey).toString("base64") }));
};

describe("atualizações", () => {
  it("compara versões por número", () => {
    expect(isNewer("0.10.0", "0.9.9")).toBe(true);
    expect(isNewer("0.6.0", "0.6.0")).toBe(false);
    expect(isNewer("0.5.9", "0.6.0")).toBe(false);
    expect(isNewer("abc", "0.6.0")).toBe(false);
  });
  it("encontra o que o script publicou e ignora versões iguais ou antigas", async () => {
    const updates = publish("0.7.0");
    expect(await findUpdate(updates, "0.6.0", key)).toEqual({ version: "0.7.0", file: path.join(updates, "TW2-Companion-Setup-0.7.0.exe") });
    expect(await findUpdate(updates, "0.7.0", key)).toBeNull();
    expect(await findUpdate(path.join(dir, "nao-existe"), "0.6.0", key)).toBeNull();
  });
  it("recusa manifesto sem assinatura, assinatura alheia e ficheiros alterados", async () => {
    const updates = publish("0.7.0");
    fs.writeFileSync(path.join(updates, "TW2-Companion-Setup-0.7.0.exe"), "instalador 0.7.X");
    expect(await findUpdate(updates, "0.6.0", key)).toBeNull();
    publish("0.7.0");
    const manifest = path.join(updates, "latest.json");
    const raw = JSON.parse(fs.readFileSync(manifest, "utf8"));
    fs.writeFileSync(manifest, JSON.stringify({ ...JSON.parse(raw.data), file: "../origem.exe" }));
    expect(await findUpdate(updates, "0.6.0", key)).toBeNull();
    publish("0.7.0");
    const item = JSON.parse(JSON.parse(fs.readFileSync(path.join(updates, "latest.json"), "utf8")).data);
    fs.writeFileSync(path.join(updates, "latest.json"), JSON.stringify(item));
    expect(await findUpdate(updates, "0.6.0", key)).toBeNull();
    const other = generateKeyPairSync("ed25519");
    signLatest(updates, item, other);
    expect(await findUpdate(updates, "0.6.0", key)).toBeNull();
    fs.writeFileSync(path.join(updates, "latest.json"), JSON.stringify({ data: JSON.stringify({ ...item, file: "../origem.exe" }), signature: raw.signature }));
    expect(await findUpdate(updates, "0.6.0", key)).toBeNull();
  });
  it("só volta atrás com o instalador anterior verificado", async () => {
    const updates = publish("0.6.0");
    publish("0.7.0");
    const old = previousInstaller(updates, "0.7.0");
    expect(old?.version).toBe("0.6.0");
    expect(await verifyInstaller(updates, old!, key)).toBe(true);
    fs.writeFileSync(old!.file, "trocado");
    expect(await verifyInstaller(updates, old!, key)).toBe(false);
    fs.rmSync(path.join(updates, "manifest-0.6.0.json"));
    expect(await verifyInstaller(updates, old!, key)).toBe(false);
  });
  it("só tenta sozinha uma vez por versão", () => {
    expect([firstAttempt(dir, "0.7.0"), firstAttempt(dir, "0.7.0"), firstAttempt(dir, "0.8.0")]).toEqual([true, false, true]);
  });
  it("um instalador que não arranca não rebenta a app", async () => {
    expect(await runInstaller({ version: "0.7.0", file: path.join(dir, "falta.exe") })).toBe(false);
  });
});
