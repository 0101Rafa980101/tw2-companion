// Junta e assina uma versão: node scripts/make-release.mjs <instalador.exe> <chave.pem> <pasta de saída>
import { createHash, sign } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const [installer, keyFile, out] = process.argv.slice(2);
if (!installer || !keyFile || !out) { console.error("Uso: node scripts/make-release.mjs <instalador.exe> <chave.pem> <pasta>"); process.exit(1); }
const appVersion = JSON.parse(fs.readFileSync("package.json", "utf8")).version;
const scriptVersion = JSON.parse(fs.readFileSync("public/estratega/estratega.json", "utf8")).version;
fs.mkdirSync(out, { recursive: true });
const add = (from, file, version) => {
  const data = fs.readFileSync(from);
  fs.writeFileSync(path.join(out, file), data);
  return { version, file, size: data.length, sha512: createHash("sha512").update(data).digest("hex") };
};
const data = JSON.stringify({
  app: add(installer, `TW2-Companion-Setup-${appVersion}.exe`, appVersion),
  estratega: add("public/estratega/estratega.js", `estratega-${scriptVersion}.js`, scriptVersion)
});
fs.writeFileSync(path.join(out, "versions.json"), JSON.stringify({ data, signature: sign(null, Buffer.from(data), fs.readFileSync(keyFile)).toString("base64") }));
console.log(`Pronto em ${out}: aplicação ${appVersion}, Estratega TW2 ${scriptVersion}`);
