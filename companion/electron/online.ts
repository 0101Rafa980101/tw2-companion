// Atualizações pela internet. O manifesto (versions.json) vem assinado: um sítio invadido não consegue instalar nada nosso por nós.
import { createHash, createPublicKey, verify } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { blockedVersion, isNewer } from "./updater";

export type Item = { version: string; file: string; size: number; sha512: string };
export type Manifest = { app: Item; estratega: Item };
type Fetch = (url: string) => Promise<Response>;

/** Só a chave pública. A privada nunca entra no projeto. */
export const PUBLIC_KEY = "MCowBQYDK2VwAyEAMA/YeKYFigv2OnTt6Frj12WmLEtQ0toCz8t818F+gto=";

const LIMITS = { app: 400_000_000, estratega: 20_000_000 };
const sha512 = (data: Uint8Array) => createHash("sha512").update(data).digest("hex");

function item(value: unknown, kind: keyof typeof LIMITS): Item | null {
  const { version, file, size, sha512: hash } = (value ?? {}) as Partial<Item>;
  if (typeof version !== "string" || !/^\d{1,5}\.\d{1,5}\.\d{1,5}$/.test(version)) return null;
  if (typeof file !== "string" || !(kind === "app" ? /^[\w.-]+\.exe$/ : /^[\w.-]+\.js$/).test(file)) return null;
  if (!Number.isInteger(size) || size! <= 0 || size! > LIMITS[kind] || typeof hash !== "string" || !/^[0-9a-f]{128}$/.test(hash)) return null;
  return { version, file, size: size!, sha512: hash };
}

/** Lê o manifesto, ou null se a assinatura não for nossa ou faltar alguma coisa. */
export function readManifest(raw: string, key = PUBLIC_KEY): Manifest | null {
  try {
    const { data, signature } = JSON.parse(raw) as { data: string; signature: string };
    const publicKey = createPublicKey({ key: Buffer.from(key, "base64"), format: "der", type: "spki" });
    if (!verify(null, Buffer.from(data), publicKey, Buffer.from(signature, "base64"))) return null;
    const parsed = JSON.parse(data) as Record<string, unknown>;
    const app = item(parsed.app, "app"), estratega = item(parsed.estratega, "estratega");
    return app && estratega ? { app, estratega } : null;
  } catch {
    return null;
  }
}

function writeWhole(file: string, data: string | Uint8Array) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(`${file}.tmp`, data);
  fs.renameSync(`${file}.tmp`, file);
}

type Progress = (version: string, percent: number) => void;
async function download(base: string, it: Item, get: Fetch, onProgress?: Progress): Promise<Uint8Array> {
  const response = await get(`${base}/${it.file}`);
  if (!response.ok) throw new Error(`${it.file}: ${response.status}`);
  const data = new Uint8Array(it.size), reader = response.body!.getReader();
  let at = 0, shown = -1;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (at + value.length > it.size) { void reader.cancel(); throw new Error(`${it.file}: ficheiro diferente do assinado`); }
    data.set(value, at);
    at += value.length;
    const percent = Math.floor(at / it.size * 100);
    if (percent !== shown) onProgress?.(it.version, shown = percent);
  }
  if (at !== it.size || sha512(data) !== it.sha512) throw new Error(`${it.file}: ficheiro diferente do assinado`);
  return data;
}

type Options = { base: string; get: Fetch; appVersion: string; scriptVersion: string; updatesDir: string; scriptDir: string; key?: string; onProgress?: Progress };

/**
 * Descarrega o que houver de novo. O instalador vai para a pasta que o atualizador já vigia;
 * a Estratega TW2 fica pronta para o próximo carregamento do jogo.
 */
export async function fetchUpdates(o: Options): Promise<{ app: string | null; estratega: string | null }> {
  const base = o.base.replace(/\/+$/, "");
  if (!base.startsWith("https://")) return { app: null, estratega: null };
  const response = await o.get(`${base}/versions.json?t=${Date.now()}`);
  if (!response.ok) throw new Error(`versions.json: ${response.status}`);
  const raw = await response.text();
  const manifest = readManifest(raw, o.key);
  if (!manifest) throw new Error("versions.json sem assinatura válida");
  const result: { app: string | null; estratega: string | null } = { app: null, estratega: null };

  const { app, estratega } = manifest;
  // A Estratega primeiro: é pequena e não deve esperar pelo instalador.
  if (isNewer(estratega.version, o.scriptVersion) && estratega.version !== blockedVersion(o.scriptDir)) {
    writeWhole(path.join(o.scriptDir, estratega.file), await download(base, estratega, o.get));
    writeWhole(path.join(o.scriptDir, "versions.json"), raw);
    result.estratega = estratega.version;
  }
  if (isNewer(app.version, o.appVersion) && app.version !== blockedVersion(o.updatesDir)) {
    const target = path.join(o.updatesDir, app.file);
    const have = fs.existsSync(target) && fs.statSync(target).size === app.size && sha512(fs.readFileSync(target)) === app.sha512;
    if (!have) {
      const data = await download(base, app, o.get, o.onProgress);
      // Fica só o instalador desta versão, para se poder voltar atrás.
      if (fs.existsSync(o.updatesDir)) for (const f of fs.readdirSync(o.updatesDir)) if (/^TW2-Companion-Setup-\d+\.\d+\.\d+\.exe$/.test(f) && f !== `TW2-Companion-Setup-${o.appVersion}.exe`) fs.rmSync(path.join(o.updatesDir, f), { force: true });
      writeWhole(target, data);
    }
    writeWhole(path.join(o.updatesDir, "latest.json"), JSON.stringify(app, null, 2));
    result.app = app.version;
  }
  return result;
}

/** A Estratega TW2 mais recente e intacta: a descarregada, ou a que vem com a aplicação. */
export function pickScript(bundledDir: string, scriptDir: string, key = PUBLIC_KEY): { version: string; code: string } {
  const bundled = JSON.parse(fs.readFileSync(path.join(bundledDir, "estratega.json"), "utf8")) as { version: string };
  try {
    const it = readManifest(fs.readFileSync(path.join(scriptDir, "versions.json"), "utf8"), key)?.estratega;
    if (it && isNewer(it.version, bundled.version) && it.version !== blockedVersion(scriptDir)) {
      const data = fs.readFileSync(path.join(scriptDir, it.file));
      if (data.length === it.size && sha512(data) === it.sha512) return { version: it.version, code: data.toString("utf8") };
    }
  } catch { /* ainda não foi descarregada nenhuma */ }
  return { version: bundled.version, code: fs.readFileSync(path.join(bundledDir, "estratega.js"), "utf8") };
}
