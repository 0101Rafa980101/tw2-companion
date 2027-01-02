// Põe um instalador na pasta de atualizações: node scripts/publish-local.mjs <instalador.exe> <versão> <pasta> <chave.pem>
import { createHash, sign } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const [installer, version, dir, keyFile] = process.argv.slice(2);
if (!installer || !/^\d+\.\d+\.\d+$/.test(version ?? "") || !dir || !keyFile) {
  console.error("Uso: node scripts/publish-local.mjs <instalador.exe> <versão> <pasta> <chave.pem>");
  process.exit(1);
}
fs.mkdirSync(dir, { recursive: true });
const file = `TW2-Companion-Setup-${version}.exe`;
const data = fs.readFileSync(installer);
fs.writeFileSync(path.join(dir, file), data);
const payload = JSON.stringify({ version, file, size: data.length, sha512: createHash("sha512").update(data).digest("hex") });
const signed = JSON.stringify({ data: payload, signature: sign(null, Buffer.from(payload), fs.readFileSync(keyFile)).toString("base64") });
// O manifesto vai no fim e de uma só vez, para a aplicação nunca ver uma versão a meio.
const temp = path.join(dir, "latest.json.tmp");
fs.writeFileSync(temp, signed);
fs.renameSync(temp, path.join(dir, "latest.json"));
fs.writeFileSync(path.join(dir, `manifest-${version}.json`), signed);
console.log(`Versão ${version} publicada em ${dir}`);
