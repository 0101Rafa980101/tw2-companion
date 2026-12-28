// Página para ver o jogo no telemóvel, servida por este computador à rede de casa. Mostra, liga e desliga partes da Estratega TW2; nunca dá ordens de jogo.
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";

/** Sempre a mesma porta, para a página guardada no telemóvel continuar a abrir. */
export const PORT = 48722;
export const HOST = "0.0.0.0";

const FILES: Record<string, [file: string, type: string]> = {
  "/": ["phone/index.html", "text/html; charset=utf-8"],
  "/app.js": ["phone/app.js", "text/javascript; charset=utf-8"],
  "/style.css": ["phone/style.css", "text/css; charset=utf-8"],
  "/icon.png": ["icon.png", "image/png"]
};
const HEADERS = {
  "cache-control": "no-store", "x-content-type-options": "nosniff", "referrer-policy": "no-referrer", "x-frame-options": "DENY",
  "content-security-policy": "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'"
};

/** Rede de casa, este computador, ou uma rede privada como a do Tailscale (100.64 a 100.127). */
export function isPrivate(address: string): boolean {
  const m = /^(?:::ffff:)?(\d+)\.(\d+)\.\d+\.\d+$/.exec(address);
  if (!m) return false;
  const a = Number(m[1]), b = Number(m[2]);
  return a === 10 || a === 127 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31) || (a === 100 && b >= 64 && b <= 127);
}

/** As placas virtuais (máquinas virtuais, WSL) têm endereços a que o telemóvel não chega. */
const VIRTUAL = /vethernet|virtual|vmware|wsl|hyper-v|docker|bluetooth|loopback/i;
const rank = (ip: string) => (ip.startsWith("192.168.") ? 0 : ip.startsWith("10.") ? 1 : ip.startsWith("172.") ? 2 : 3);
export function localAddresses(all: NodeJS.Dict<os.NetworkInterfaceInfo[]> = os.networkInterfaces()): string[] {
  return Object.entries(all).filter(([name]) => !VIRTUAL.test(name))
    .flatMap(([, list]) => (list ?? []).filter(i => i.family === "IPv4" && !i.internal && isPrivate(i.address)).map(i => i.address))
    .sort((a, b) => rank(a) - rank(b));
}

const hash = (s: string) => createHash("sha256").update(s).digest();
const same = (a: string, b: string) => timingSafeEqual(hash(a), hash(b));

export type PhoneStatus = { on: boolean; links: string[]; error: string | null };
type Config = {
  dist: string; host?: string; port?: number;
  /** O código fica cifrado neste computador. Haver código é estar ligado. */
  load: () => string | null; save: (token: string | null) => boolean;
  state: () => Promise<unknown>; stop: () => Promise<void>;
  /** Ligar ou desligar uma parte; falso se o pedido não fizer sentido. */
  turn: (request: unknown) => Promise<boolean>;
};
const BODY = 500;

export function createPhone(c: Config) {
  let server: http.Server | null = null, token: string | null = null, error: string | null = null;

  /** Lê sempre até ao fim, mas só guarda pedidos pequenos. */
  const read = (req: http.IncomingMessage) => new Promise<string>(done => {
    let body = "", size = 0;
    req.on("data", (d: Buffer) => { size += d.length; if (size <= BODY) body += d.toString("utf8"); });
    req.on("end", () => done(size <= BODY ? body : ""));
    req.on("error", () => done(""));
  });
  const parse = (body: string): unknown => { try { return JSON.parse(body) as unknown; } catch { return null; } };

  async function answer(req: http.IncomingMessage, res: http.ServerResponse) {
    const sent = read(req);
    const send = (status: number, type: string, body: string | Buffer) => { res.writeHead(status, { ...HEADERS, "content-type": type }); res.end(body); };
    const json = (status: number, body: unknown) => send(status, "application/json; charset=utf-8", JSON.stringify(body));
    // Endereço em números e só da rede privada: um site na internet não consegue fazer-se passar por esta página.
    if (!isPrivate(req.socket.remoteAddress ?? "") || !isPrivate((req.headers.host ?? "").replace(/:\d+$/, ""))) { json(403, { error: "rede" }); return; }
    const url = (req.url ?? "").split("?")[0], file = Object.hasOwn(FILES, url) ? FILES[url] : undefined;
    if (file && req.method === "GET") { send(200, file[1], await fs.promises.readFile(path.join(c.dist, file[0]))); return; }
    const key = /^Bearer ([\w-]{20,100})$/.exec(req.headers.authorization ?? "")?.[1];
    if (!key || !token || !same(key, token)) { json(401, { error: "codigo" }); return; }
    if (url === "/api/estado" && req.method === "GET") json(200, await c.state());
    else if (url === "/api/parar" && req.method === "POST") { await c.stop(); json(200, await c.state()); }
    else if (url === "/api/ligar" && req.method === "POST") { if (await c.turn(parse(await sent))) json(200, await c.state()); else json(400, { error: "pedido" }); }
    else json(404, { error: "nada" });
  }

  const close = () => new Promise<void>(done => {
    const s = server;
    server = null;
    if (!s) { done(); return; }
    s.close(() => done());
    s.closeAllConnections();
  });
  const listen = () => new Promise<void>(done => {
    const s = http.createServer({ requestTimeout: 10_000, headersTimeout: 10_000 }, (req, res) => {
      answer(req, res).catch((e: unknown) => { console.error("Telemóvel:", e); if (!res.headersSent) res.writeHead(500, HEADERS); res.end(); });
    });
    s.maxConnections = 30;
    s.on("error", (e: NodeJS.ErrnoException) => {
      error = e.code === "EADDRINUSE" ? "A porta já está a ser usada por outro programa" : "O Windows não deixou abrir a ligação";
      if (server === s) server = null;
      done();
    });
    s.listen(c.port ?? PORT, c.host ?? HOST, () => { error = null; server = s; done(); });
  });

  const status = (): PhoneStatus => ({ on: token !== null, error, links: token && server ? localAddresses().map(ip => `http://${ip}:${c.port ?? PORT}/#${token}`) : [] });
  return {
    status,
    /** Ao abrir a aplicação: só liga se tinha ficado ligado. */
    async start() { token = c.load(); if (token && !server) await listen(); return status(); },
    /** Ligar, ou trocar o código: quem tinha o antigo deixa de entrar. */
    async renew() {
      const next = randomBytes(24).toString("base64url");
      if (!c.save(next)) { error = "Não consegui guardar o código neste computador"; return status(); }
      token = next;
      if (!server) await listen();
      return status();
    },
    async off() { token = null; error = null; c.save(null); await close(); return status(); }
  };
}
