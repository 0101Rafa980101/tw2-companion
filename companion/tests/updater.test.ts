import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { findUpdate, firstAttempt, isNewer, runInstaller } from "../electron/updater";

let dir = "";
beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), "tw2-up-")); });
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));
const publish = (version: string) => {
  const exe = path.join(dir, "origem.bin");
  fs.writeFileSync(exe, `instalador ${version}`);
  execFileSync(process.execPath, ["scripts/publish-local.mjs", exe, version, path.join(dir, "updates")]);
  return path.join(dir, "updates");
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
    expect(await findUpdate(updates, "0.6.0")).toEqual({ version: "0.7.0", file: path.join(updates, "TW2-Companion-Setup-0.7.0.exe") });
    expect(await findUpdate(updates, "0.7.0")).toBeNull();
    expect(await findUpdate(path.join(dir, "nao-existe"), "0.6.0")).toBeNull();
  });
  it("recusa ficheiros alterados e caminhos fora da pasta", async () => {
    const updates = publish("0.7.0");
    fs.writeFileSync(path.join(updates, "TW2-Companion-Setup-0.7.0.exe"), "instalador 0.7.X");
    expect(await findUpdate(updates, "0.6.0")).toBeNull();
    publish("0.7.0");
    const manifest = path.join(updates, "latest.json");
    const raw = JSON.parse(fs.readFileSync(manifest, "utf8"));
    fs.writeFileSync(manifest, JSON.stringify({ ...raw, file: "../origem.exe" }));
    expect(await findUpdate(updates, "0.6.0")).toBeNull();
  });
  it("só tenta sozinha uma vez por versão", () => {
    expect([firstAttempt(dir, "0.7.0"), firstAttempt(dir, "0.7.0"), firstAttempt(dir, "0.8.0")]).toEqual([true, false, true]);
  });
  it("um instalador que não arranca não rebenta a app", async () => {
    expect(await runInstaller({ version: "0.7.0", file: path.join(dir, "falta.exe") })).toBe(false);
  });
});
