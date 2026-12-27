// Põe um instalador na pasta de atualizações: node scripts/publish-local.mjs <instalador.exe> <versão> <pasta>
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const [installer, version, dir] = process.argv.slice(2);
if (!installer || !/^\d+\.\d+\.\d+$/.test(version ?? "") || !dir) {
  console.error("Uso: node scripts/publish-local.mjs <instalador.exe> <versão> <pasta>");
  process.exit(1);
}
fs.mkdirSync(dir, { recursive: true });
const file = `TW2-Companion-Setup-${version}.exe`;
const data = fs.readFileSync(installer);
fs.writeFileSync(path.join(dir, file), data);
// O latest.json vai no fim e de uma só vez, para a aplicação nunca ver uma versão a meio.
const temp = path.join(dir, "latest.json.tmp");
fs.writeFileSync(temp, JSON.stringify({ version, file, size: data.length, sha512: createHash("sha512").update(data).digest("hex") }, null, 2));
fs.renameSync(temp, path.join(dir, "latest.json"));
console.log(`Versão ${version} publicada em ${dir}`);
