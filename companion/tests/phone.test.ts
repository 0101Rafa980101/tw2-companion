import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createBridge, readLive } from "../electron/bridge";
import { createPhone, isPrivate, localAddresses } from "../electron/phone";

type Reply = { status: number; body: string; headers: http.IncomingHttpHeaders };
let dir = "", port = 0, stored: string | null = null, phone: ReturnType<typeof createPhone>;
const state = vi.fn(() => Promise.resolve({ worlds: [] })), stop = vi.fn(() => Promise.resolve()), turn = vi.fn((r: unknown) => Promise.resolve(!!r));
const freePort = () => new Promise<number>(done => { const s = http.createServer().listen(0, "127.0.0.1", () => { const p = (s.address() as { port: number }).port; s.close(() => done(p)); }); });
const make = (o = {}) => createPhone({ dist: dir, host: "127.0.0.1", port, load: () => stored, save: t => { stored = t; return true; }, state, stop, turn, ...o });
const ask = (url: string, o: { method?: string; key?: string | null; host?: string; body?: string } = {}) => new Promise<Reply>((done, fail) => {
  const key = o.key === undefined ? stored : o.key;
  const req = http.request({ host: "127.0.0.1", port, path: url, method: o.method ?? "GET", headers: { host: o.host ?? `192.168.1.5:${port}`, ...(key ? { authorization: `Bearer ${key}` } : {}) } }, r => { let body = ""; r.on("data", d => { body += String(d); }); r.on("end", () => done({ status: r.statusCode!, body, headers: r.headers })); });
  req.on("error", fail); req.end(o.body);
});
beforeEach(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "tw2-ph-")); fs.mkdirSync(path.join(dir, "phone")); fs.writeFileSync(path.join(dir, "phone/index.html"), "pagina"); fs.writeFileSync(path.join(dir, "segredo.txt"), "segredo");
  stored = null; port = await freePort(); state.mockClear(); stop.mockClear(); turn.mockClear(); phone = make();
});
afterEach(() => phone.off());

describe("Página do telemóvel", () => {
  it("vem desligada, e fica como estava ao reabrir", async () => {
    expect(await phone.start()).toEqual({ on: false, links: [], error: null }); await expect(ask("/")).rejects.toThrow();
    expect((await phone.renew()).on).toBe(true); expect(stored).toMatch(/^[\w-]{32}$/); expect((await ask("/")).body).toBe("pagina");
    await phone.off(); expect(stored).toBeNull(); await expect(ask("/")).rejects.toThrow();
    stored = "a".repeat(32); expect((await phone.start()).on).toBe(true); expect((await ask("/api/estado")).status).toBe(200);
  });
  it("sem o código certo não mostra nem pára nada", async () => {
    await phone.renew(); const old = stored!;
    for (const key of [null, "x".repeat(32), old.slice(0, -1), `${old}a`]) { expect((await ask("/api/estado", { key })).status).toBe(401); expect((await ask("/api/parar", { key, method: "POST" })).status).toBe(401); }
    expect((await ask(`/api/estado?k=${old}`, { key: null })).status).toBe(401);
    expect(state).not.toHaveBeenCalled(); expect(stop).not.toHaveBeenCalled();
    await phone.renew(); expect((await ask("/api/estado", { key: old })).status).toBe(401); expect((await ask("/api/estado")).status).toBe(200);
  });
  it("parar tudo só com um pedido próprio", async () => {
    await phone.renew(); expect((await ask("/api/parar")).status).toBe(404); expect(stop).not.toHaveBeenCalled();
    expect((await ask("/api/parar", { method: "POST" })).status).toBe(200); expect(stop).toHaveBeenCalledTimes(1);
  });
  it("ligar uma parte: só com o código, e só pedidos pequenos e bem feitos", async () => {
    await phone.renew(); const post = (body: string, o = {}) => ask("/api/ligar", { method: "POST", body, ...o });
    expect((await post('{"id":1}')).status).toBe(200); expect(turn).toHaveBeenLastCalledWith({ id: 1 });
    expect((await post("{")).status).toBe(400); expect((await post(`"${"x".repeat(9000)}"`)).status).toBe(400); expect(turn).toHaveBeenLastCalledWith(null);
    turn.mockClear(); expect((await post('{"id":1}', { key: "y".repeat(32) })).status).toBe(401); expect((await ask("/api/ligar")).status).toBe(404); expect(turn).not.toHaveBeenCalled();
  });
  it("não dá outros ficheiros nem aceita nomes de sites", async () => {
    await phone.renew();
    for (const url of ["/segredo.txt", "/../segredo.txt", "/phone/../segredo.txt", "/%2e%2e/segredo.txt", "/__proto__", "/constructor"]) { const r = await ask(url); expect(r.status).toBe(404); expect(r.body).not.toContain("segredo"); }
    for (const host of ["mau.example", "8.8.8.8", "192.168.1.5.mau.example"]) expect((await ask("/api/estado", { host })).status).toBe(403);
    const r = await ask("/"); expect(r.headers["content-security-policy"]).toContain("default-src 'none'"); expect(r.headers["access-control-allow-origin"]).toBeUndefined();
  });
  it("diz quando a porta está ocupada", async () => {
    await phone.renew(); const other = make(); const s = await other.renew(); expect(s.error).toContain("porta"); expect(s.links).toEqual([]);
  });
  it("só a rede de casa, e primeiro o endereço mais provável", () => {
    expect(["192.168.1.2", "10.0.0.1", "172.16.0.1", "172.31.0.1", "100.64.0.1", "127.0.0.1", "::ffff:192.168.1.2"].every(isPrivate)).toBe(true);
    expect(["8.8.8.8", "172.32.0.1", "192.169.1.1", "100.128.0.1", "::1", "", "192.168.1.2.x"].some(isPrivate)).toBe(false);
    const net = (address: string, internal = false) => [{ family: "IPv4", address, internal } as os.NetworkInterfaceInfo];
    expect(localAddresses({ "vEthernet (WSL)": net("172.20.0.1"), Tailscale: net("100.70.0.1"), "Wi-Fi": net("192.168.1.9"), Loopback: net("127.0.0.1", true), Cabo: net("8.8.4.4") })).toEqual(["192.168.1.9", "100.70.0.1"]);
  });
});

describe("Dados para o telemóvel", () => {
  const live = { farm: 5.4, attacksTotal: 1, attacks: [{ noble: 1, player: "<b>x\u0000", time: "x" }], commandsRunning: true, commands: "x", villages: [{ name: "A", ready: true, resources: [1, "x"], jobs: [{ name: "Muralha", level: 2, time: 9 }], lixo: 1 }] };
  it("limpa o que vem do jogo", () => {
    for (const raw of [null, "x", "{}", 1]) expect(readLive(raw)).toBeNull();
    expect(readLive(JSON.stringify(live))).toEqual({ modules: [], days: [], weeks: [], growth: [], farm: 5, attacksTotal: 1, commandsTotal: 0, commandsRunning: true, commands: [], attacks: [{ guess: "", help: [], noble: false, unit: "", player: "<b>x", origin: "", target: "", time: 0 }], villages: [{ name: "A", x: 0, y: 0, points: 0, ready: true, storage: 0, food: 0, troops: 0, next: "", full: null, goal: null, resources: [1, 0, 0], jobs: [{ name: "Muralha", level: 2, time: 9 }] }] });
  });
  it("pergunta ao jogo uma vez para vários telemóveis, e não espera por um separador bloqueado", async () => {
    let clock = 0, asked = 0; const none = () => undefined;
    const b = createBridge({ dir, now: () => new Date(clock), options: () => ({ resume: false, summary: false, summaryHour: 22 }), onStatus: none, onEvent: none, onConnection: none, onSummary: none, onWorld: none, onResumed: none, onWeekly: none });
    const page = (id: number, reply: () => Promise<unknown>) => ({ id, isDestroyed: () => false, executeJavaScript: (code: string) => { if (code.includes("getLive")) { asked++; return reply(); } return Promise.resolve(code.includes("poll") ? JSON.stringify({ world: { id: `pt${id}` }, running: [{ label: "Farmer", name: "Farm" }] }) : null); } });
    b.track(page(1, () => Promise.resolve(JSON.stringify(live))), "a"); b.track(page(2, () => new Promise(none)), "b"); await b.poll();
    const [r] = await Promise.all([b.live(), b.live(), b.live()]); expect(asked).toBe(2);
    expect(r.map(w => [w.world, w.running, w.live?.farm ?? null])).toEqual([["pt1", ["Farm"], 5], ["pt2", ["Farm"], null]]);
    clock = 5000; void b.live(); expect(asked).toBe(4);
  }, 10_000);
});
