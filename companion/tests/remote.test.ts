import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createBridge, readLive } from "../electron/bridge";
import { createRemote, open, roomOf, seal, SITE } from "../electron/remote";

type Sent = { sala: string; de: string; texto?: string };
type Message = { n: number; estado?: { x: number }; feito?: { id: string; ok: boolean }[]; fim?: boolean };
let clock = 0, box: Sent[] = [], reply: unknown = { outro: null }, stored: string | null = null;
const state = vi.fn(() => Promise.resolve({ x: 1 })), stop = vi.fn(() => Promise.resolve()), turn = vi.fn((r: unknown) => Promise.resolve(!!r));
const make = () => createRemote({ load: () => stored, save: t => { stored = t; return true; }, post: body => { box.push(JSON.parse(body) as Sent); return reply instanceof Error ? Promise.reject(reply) : Promise.resolve(reply); }, state, stop, turn, now: () => clock });
const read = (s?: Sent) => open(stored!, "pc", s?.texto ?? "") as Message;
const from = (order: object | null, idade = 0) => { reply = { outro: { texto: order ? seal(stored!, "tel", order) : "", idade } }; };
/** Ligado, e sem o relógio próprio: cada passo é dado pelo teste. */
const started = async () => { const r = make(); r.renew(); await vi.advanceTimersByTimeAsync(0); box = []; return r; };

beforeEach(() => { vi.useFakeTimers(); clock = 1e12; box = []; reply = { outro: null }; stored = null; for (const f of [state, stop, turn]) f.mockClear(); });
afterEach(() => { vi.clearAllTimers(); vi.useRealTimers(); });

describe("mensagens cifradas", () => {
  it("só abrem com o mesmo código, no mesmo sentido e sem alterações", () => {
    const a = "a".repeat(43), text = seal(a, "tel", { ç: "ã" });
    expect(open(a, "tel", text)).toEqual({ ç: "ã" }); expect(seal(a, "tel", 1)).not.toBe(seal(a, "tel", 1));
    const changed = Buffer.from(text, "base64"); changed[14] ^= 1;
    for (const [k, w, t] of [["b".repeat(43), "tel", text], [a, "pc", text], [a, "tel", changed.toString("base64")], [a, "tel", ""], [a, "tel", "xx"]] as const) expect(open(k, w, t)).toBeNull();
    expect(roomOf(a)).toMatch(/^[0-9a-f]{32}$/); expect(roomOf(a)).not.toBe(roomOf("b".repeat(43)));
  });
});

describe("ligação ao telemóvel", () => {
  it("desligada não fala com ninguém; ligada, o código nunca segue na mensagem", async () => {
    const r = make(); r.start(); await vi.advanceTimersByTimeAsync(60_000); expect(box).toEqual([]); expect(r.status()).toEqual({ on: false, link: null, error: null });
    r.renew(); await vi.advanceTimersByTimeAsync(0); expect(r.status().link).toBe(`${SITE}/#${stored}`); expect(stored).toMatch(/^[\w-]{43}$/);
    expect(box[0].sala).toBe(roomOf(stored!)); expect(JSON.stringify(box)).not.toContain(stored); expect(read(box[0]).estado).toEqual({ x: 1 });
  });
  it("sem ninguém a ver só pergunta; com alguém a ver manda dados seguidos", async () => {
    const r = await started(); clock += 12_000; expect(await r.step()).toBe(12_000); expect(box[0].texto).toBeUndefined();
    from(null); expect(await r.step()).toBe(0); expect(await r.step()).toBe(2500); expect(read(box[2]).estado).toEqual({ x: 1 });
    from(null, 60_000); clock += 30_000; expect(await r.step()).toBe(12_000);
    reply = { outro: null }; clock += 600_001; await r.step(); expect(box.at(-1)?.texto).toBeTruthy();
  });
  it("cumpre cada ordem uma vez e responde logo", async () => {
    const r = await started(); from(null); await r.step(); await r.step(); const n = read(box.at(-1)).n;
    from({ id: "ordem-0001", ref: n, tipo: "ligar", pedido: { id: 1 } }); expect(await r.step()).toBe(0); expect(turn).toHaveBeenCalledWith({ id: 1 });
    await r.step(); await r.step(); expect(turn).toHaveBeenCalledTimes(1); const m = read(box.at(-1)); expect(m.feito).toEqual([{ id: "ordem-0001", ok: true }]); expect(m.n).toBeGreaterThan(n);
    from({ id: "ordem-0002", ref: n, tipo: "parar" }); await r.step(); expect(stop).toHaveBeenCalledTimes(1);
    turn.mockRejectedValueOnce(new Error("x")); vi.spyOn(console, "error").mockImplementationOnce(() => undefined);
    from({ id: "ordem-0003", ref: n, tipo: "ligar", pedido: 1 }); await r.step(); await r.step(); expect(read(box.at(-1)).feito?.at(-1)).toEqual({ id: "ordem-0003", ok: false });
  });
  it("recusa ordens velhas, inventadas ou de outro código", async () => {
    const r = await started(); from(null); await r.step(); await r.step(); const n = read(box.at(-1)).n;
    for (const o of [{ id: "ordem-0001", ref: n + 5, tipo: "parar" }, { id: "x", ref: n, tipo: "parar" }, { ref: n, tipo: "parar" }, { id: "ordem-0001", tipo: "parar" }]) { from(o); await r.step(); }
    reply = { outro: { texto: seal("z".repeat(43), "tel", { id: "ordem-0001", ref: n, tipo: "parar" }), idade: 0 } }; await r.step();
    reply = { outro: { texto: seal(stored!, "pc", { id: "ordem-0001", ref: n, tipo: "parar" }), idade: 0 } }; await r.step();
    clock += 61_000; from({ id: "ordem-0001", ref: n, tipo: "parar" }); await r.step(); expect(stop).not.toHaveBeenCalled();
    for (const odd of [null, 1, "x", { outro: 1 }, { outro: { idade: "x", texto: 3 } }]) { reply = odd; expect(await r.step()).toBeGreaterThan(0); }
  });
  it("sem internet espera cada vez mais, avisa e recupera", async () => {
    const r = await started(); reply = new Error("rede"); const waits = []; for (let i = 0; i < 6; i++) waits.push(await r.step());
    expect(waits).toEqual([5000, 10_000, 20_000, 40_000, 60_000, 60_000]); expect(r.status().error).toContain("Sem ligação");
    reply = { outro: null }; await r.step(); expect(r.status().error).toBeNull();
  });
  it("trocar ou desligar avisa quem tinha o código antigo", async () => {
    const r = await started(), old = stored!; r.renew(); expect(stored).not.toBe(old);
    expect(open(old, "pc", box.find(b => b.sala === roomOf(old))!.texto!)).toMatchObject({ fim: true });
    await vi.advanceTimersByTimeAsync(0); expect(box.at(-1)?.sala).toBe(roomOf(stored!));
    const last = stored!; box = []; expect(r.off().on).toBe(false); expect(open(last, "pc", box[0].texto!)).toMatchObject({ fim: true }); expect(stored).toBeNull();
    box = []; await vi.advanceTimersByTimeAsync(120_000); expect(box).toEqual([]);
  });
});

describe("Dados para o telemóvel", () => {
  let dir = "";
  beforeEach(() => { vi.useRealTimers(); dir = fs.mkdtempSync(path.join(os.tmpdir(), "tw2-")); });
  afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));
  const live = { farm: 5.4, attacksTotal: 1, attacks: [{ noble: 1, player: "<b>x\u0000", time: "x" }], commandsRunning: true, commands: "x", villages: [{ name: "A", ready: true, resources: [1, "x"], jobs: [{ name: "Muralha", level: 2, time: 9 }], lixo: 1 }] };
  it("limpa o que vem do jogo", () => {
    for (const raw of [null, "x", "{}", 1]) expect(readLive(raw)).toBeNull();
    expect(readLive(JSON.stringify(live))).toEqual({ modules: [], days: [], weeks: [], growth: [], farm: 5, attacksTotal: 1, commandsTotal: 0, commandsRunning: true, commands: [], logs: [], attacks: [{ guess: "", help: [], noble: false, unit: "", player: "<b>x", origin: "", target: "", time: 0 }], villages: [{ name: "A", x: 0, y: 0, points: 0, ready: true, storage: 0, food: 0, troops: 0, next: "", full: null, goal: null, resources: [1, 0, 0], jobs: [{ name: "Muralha", level: 2, time: 9 }] }] });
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
