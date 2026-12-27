// Copia a Estratega TW2 já gerada (twoverflow/dist/extension) para public/estratega, para a aplicação e a extensão usarem o mesmo código.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const from = process.argv[2] ?? path.join(root, "../twoverflow/dist/extension");
const to = path.join(root, "public/estratega");
if (!fs.existsSync(path.join(from, "tw2overflow.js"))) {
  if (fs.existsSync(path.join(to, "estratega.js"))) { console.log("Estratega TW2: fica a cópia que já existe"); process.exit(0); }
  console.error(`Não encontrei a Estratega TW2 em ${from}`);
  process.exit(1);
}
fs.mkdirSync(to, { recursive: true });
fs.copyFileSync(path.join(from, "tw2overflow.js"), path.join(to, "estratega.js"));
fs.copyFileSync(path.join(from, "LICENCE.txt"), path.join(to, "LICENCE.txt"));
const { version } = JSON.parse(fs.readFileSync(path.join(from, "manifest.json"), "utf8"));
fs.writeFileSync(path.join(to, "estratega.json"), JSON.stringify({ version }));
console.log(`Estratega TW2 ${version} copiada`);
