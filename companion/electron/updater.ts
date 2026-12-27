// Atualizações a partir de uma pasta deste computador (dados da aplicação/updates).
// Cada versão é um instalador e um latest.json com o nome, o tamanho e o SHA-512, escritos por scripts/publish-local.mjs.
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

export type Update = { version: string; file: string };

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

/** Devolve a versão nova já verificada, ou null. Um ficheiro a meio da cópia ou alterado não passa no SHA-512. */
export async function findUpdate(dir: string, current: string): Promise<Update | null> {
  try {
    const raw = JSON.parse(await fs.promises.readFile(path.join(dir, "latest.json"), "utf8")) as Record<string, unknown>;
    const { version, file, sha512: expected, size } = raw;
    if (typeof version !== "string" || typeof file !== "string" || typeof expected !== "string" || !isNewer(version, current)) return null;
    // Só um .exe dentro da própria pasta.
    if (version === blockedVersion(dir)) return null;
    if (path.basename(file) !== file || !/^[\w.-]+\.exe$/.test(file)) return null;
    const full = path.join(dir, file);
    if ((await fs.promises.stat(full)).size !== size || (await sha512(full)) !== expected.toLowerCase()) return null;
    return { version, file: full };
  } catch {
    return null;
  }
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
