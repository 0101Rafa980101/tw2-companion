// Caixa de correio entre o TW2 Companion e o telemóvel. Só passa texto cifrado: a chave está no código QR e nunca chega aqui.
import { getCache } from "@vercel/functions";

const LIMIT = 400_000, TTL = { pc: 7 * 86400, tel: 120 };
const WINDOW = 60, IP_MAX = 90, ROOM_MAX = 80;
const reply = (status, body) => Response.json(body, { status, headers: { "cache-control": "no-store" } });

const ipOf = request => (request.headers.get("x-forwarded-for") || request.headers.get("x-real-ip") || "local").split(",")[0].trim().slice(0, 64);

async function overLimit(cache, key, max) {
  const slot = Math.floor(Date.now() / (WINDOW * 1000));
  const id = `${key}-${slot}`;
  const n = Number(await cache.get(id) ?? 0) + 1;
  await cache.set(id, n, { ttl: WINDOW * 2 });
  return n > max;
}

export async function POST(request) {
  if (Number(request.headers.get("content-length") ?? 0) > LIMIT) return reply(413, { error: "tamanho" });
  let m;
  try { const text = await request.text(); if (text.length > LIMIT) return reply(413, { error: "tamanho" }); m = JSON.parse(text); } catch { return reply(400, { error: "pedido" }); }
  const { sala, de, texto } = m ?? {};
  if (typeof sala !== "string" || !/^[0-9a-f]{32}$/.test(sala) || (de !== "pc" && de !== "tel")) return reply(400, { error: "pedido" });
  if (texto !== undefined && (typeof texto !== "string" || !/^[A-Za-z0-9+/=]+$/.test(texto))) return reply(400, { error: "pedido" });
  const cache = getCache({ namespace: "caixa" });
  if (await overLimit(cache, `ip-${ipOf(request)}`, IP_MAX) || await overLimit(cache, `sala-${sala}`, ROOM_MAX)) return reply(429, { error: "limite" });
  const other = de === "pc" ? "tel" : "pc", now = Date.now();
  const [found] = await Promise.all([
    cache.get(`${sala}-${other}`),
    // O telemóvel escreve sempre: é assim que o computador sabe que alguém está a ver.
    de === "tel" || texto ? cache.set(`${sala}-${de}`, { texto: texto ?? "", em: now }, { ttl: TTL[de] }) : null
  ]);
  return reply(200, { outro: found ? { texto: found.texto, idade: Math.max(0, now - found.em) } : null });
}
