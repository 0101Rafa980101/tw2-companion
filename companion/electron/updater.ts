// Atualizações a partir de uma pasta deste computador (dados da aplicação/updates).
// Cada versão é um instalador e um manifesto assinado (versions.json ou latest.json), escritos por scripts/publish-local.mjs ou descarregados já assinados.
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { PUBLIC_KEY, readSigned } from "./sign";

export type Update = { version: string; file: string };
export type AppItem = { version: string; file: string; size: number; sha512: string };

/** Só números: «0.10.0» é mais recente do que «0.9.9». */
export function isNewer(candidate: string, current: string): boolean {
  const parse = (v: string) => /^(\d{1,5})\.(\d{1,5})\.(\d{1,5})$/.exec(v)?.slice(1).map(Number);
  const a = parse(candidate), b = parse(current);
  if (!a || !b) return false;
  const i = a.findIndex((n, k) => n !== b[k]);
  return i >= 0 && a[i] > b[i];
}

function sha512(file: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = createHash("sha512");
    fs.createReadStream(file).on("error", reject).on("data", chunk => hash.update(chunk)).on("end", () => resolve(hash.digest("hex")));
  });
}

function appItem(value: unknown): AppItem | null {
  const { version, file, size, sha512: hash } = (value ?? {}) as Partial<AppItem>;
  if (typeof version !== "string" || !/^\d{1,5}\.\d{1,5}\.\d{1,5}$/.test(version)) return null;
  if (typeof file !== "string" || path.basename(file) !== file || !/^[\w.-]+\.exe$/.test(file)) return null;
  if (!Number.isInteger(size) || size! <= 0 || typeof hash !== "string" || !/^[0-9a-f]{128}$/.test(hash)) return null;
  return { version, file, size: size!, sha512: hash };
}

/** Lê versions.json ou latest.json assinado. Sem assinatura válida não há atualização. */
export function readSignedApp(raw: string, key = PUBLIC_KEY): AppItem | null {
  const data = readSigned(raw, key);
  if (!data) return null;
  try {
    const parsed = JSON.parse(data) as Record<string, unknown>;
    return appItem(parsed.app ?? parsed);
  } catch {
    return null;
  }
}

async function matches(file: string, item: AppItem): Promise<boolean> {
  try {
    return (await fs.promises.stat(file)).size === item.size && (await sha512(file)) === item.sha512;
  } catch {
    return false;
  }
}

async function signedManifest(dir: string, key: string): Promise<{ raw: string; item: AppItem } | null> {
  for (const name of ["versions.json", "latest.json"]) {
    try {
      const raw = await fs.promises.readFile(path.join(dir, name), "utf8");
      const item = readSignedApp(raw, key);
      if (item) return { raw, item };
    } catch { /* ainda não há este ficheiro */ }
  }
  return null;
}

/** Devolve a versão nova já verificada, ou null. Sem assinatura, a meio da cópia ou alterado, não passa. */
export async function findUpdate(dir: string, current: string, key = PUBLIC_KEY): Promise<Update | null> {
  try {
    const found = await signedManifest(dir, key);
    if (!found || !isNewer(found.item.version, current) || found.item.version === blockedVersion(dir)) return null;
    const full = path.join(dir, found.item.file);
    if (!(await matches(full, found.item))) return null;
    return { version: found.item.version, file: full };
  } catch {
    return null;
  }
}

/** Confirma o instalador com o manifesto assinado desta versão, antes de o correr. */
export async function verifyInstaller(dir: string, update: Update, key = PUBLIC_KEY): Promise<boolean> {
  const name = path.basename(update.file);
  if (name !== path.basename(update.file) || !INSTALLER.test(name) || path.dirname(update.file) !== dir) return false;
  const candidates = [`manifest-${update.version}.json`, "versions.json", "latest.json"];
  for (const file of candidates) {
    try {
      const item = readSignedApp(await fs.promises.readFile(path.join(dir, file), "utf8"), key);
      if (item && item.version === update.version && item.file === name && await matches(update.file, item)) return true;
    } catch { /* tenta o manifesto seguinte */ }
  }
  return false;
}

/** Guarda o manifesto assinado desta versão, para se poder voltar atrás com a mesma verificação. */
export function keepManifest(dir: string, version: string, raw: string) {
  fs.mkdirSync(dir, { recursive: true });
  const target = path.join(dir, `manifest-${version}.json`);
  fs.writeFileSync(`${target}.tmp`, raw);
  fs.renameSync(`${target}.tmp`, target);
}

/** A versão de que o jogador voltou atrás não se instala outra vez; a seguinte já sim. */
export function blockedVersion(dir: string): string {
  try { return fs.readFileSync(path.join(dir, "blocked.txt"), "utf8").trim(); } catch { return ""; }
}
export function blockVersion(dir: string, version: string) {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "blocked.txt"), version);
}

const INSTALLER = /^TW2-Companion-Setup-(\d+\.\d+\.\d+)\.exe$/;
/** O instalador guardado mais recente que seja anterior a esta versão. */
export function previousInstaller(dir: string, current: string): Update | null {
  let best: Update | null = null;
  try {
    for (const name of fs.readdirSync(dir)) {
      const version = INSTALLER.exec(name)?.[1];
      if (version && isNewer(current, version) && (!best || isNewer(version, best.version))) best = { version, file: path.join(dir, name) };
    }
  } catch { /* ainda não há pasta */ }
  return best;
}

/** Na abertura só se tenta cada versão uma vez: se a instalação falhar, a app abre na mesma em vez de ficar num ciclo. */
export function firstAttempt(dir: string, version: string): boolean {
  const marker = path.join(dir, "attempted.txt");
  try { if (fs.readFileSync(marker, "utf8").trim() === version) return false; } catch { /* ainda não houve tentativas */ }
  try { fs.writeFileSync(marker, version); return true; } catch { return false; }
}

/** Instala em silêncio e volta a abrir a aplicação. Quem chama tem de sair logo a seguir. */
export function runInstaller(update: Update, launch: typeof spawn = spawn): Promise<boolean> {
  return new Promise(resolve => {
    const child = launch(update.file, ["--updated", "/S", "--force-run"], { detached: true, stdio: "ignore" });
    child.once("error", () => resolve(false));
    child.once("spawn", () => { child.unref(); resolve(true); });
  });
}
