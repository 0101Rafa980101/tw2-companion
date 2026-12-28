import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createBridge, readStatus, summaryText } from "../electron/bridge";
import { sendDiscord, validWebhook } from "../electron/discord";
import { readDiscord, wantsEvent } from "../electron/warnings";

const KEY = "pt.tribalwars2.com/pt99/1";
let dir = "", ids = 0, clock = new Date(2027, 0, 5, 12);
beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), "tw2-br-")); clock = new Date(2027, 0, 5, 12); });

/** Um mundo a fingir, com as mesmas funções que a Estratega TW2 dá à aplicação. */
function game(on: string[] = [], ready = true) {
  const g = { on, events: [] as unknown[], paused: [] as string[], ready, gone: false, resumed: [] as string[][] };
  const api = {
    poll: () => ({ world: { id: "pt99", name: "Mundo 99" }, running: g.on.map(label => ({ label, name: `n${label}` })), paused: g.paused, events: g.events.splice(0) }),
    stopAll: () => { g.on = []; }, backup: () => '{"app":"x"}',
    resume: (l: string[]) => { g.resumed.push(l); const s = l.filter(x => !g.on.includes(x)); g.on = [...g.on, ...s]; return s; },
    getSummary: () => ({ points: 1500, pointsChange: 100, troopsChange: -20, farm: 90000, built: 4 })
  };
  const page = { id: ++ids, isDestroyed: () => g.gone, executeJavaScript: (code: string) => Promise.resolve(new Function("window", `return ${code}`)(g.ready ? { estrategaTW2: api } : {}) as unknown) };
  return { g, page };
}
const setup = (o = {}) => {
  const calls = { onStatus: vi.fn(), onEvent: vi.fn(), onConnection: vi.fn(), onSummary: vi.fn(), onWorld: vi.fn(), onResumed: vi.fn() };
  return { ...calls, b: createBridge({ dir, now: () => clock, options: () => ({ resume: true, summary: true, summaryHour: 22, ...o }), ...calls }) };
};

describe("ligação à Estratega TW2", () => {
  it("volta a ligar o que estava ligado, mesmo depois de reabrir a aplicação", async () => {
    const a = game(["Farmer", "Builder"]), s = setup(); s.b.track(a.page, KEY); await s.b.poll();
    expect(a.g.resumed).toEqual([]); expect(s.onWorld).toHaveBeenCalledWith(a.page.id, "Mundo 99");
    const b = game([], false), t = setup(); t.b.track(b.page, KEY); await t.b.poll(); expect(b.g.resumed).toEqual([]);
    b.g.ready = true; await t.b.poll(); await t.b.poll();
    expect(b.g.resumed).toEqual([["Builder", "Farmer"]]); expect(t.onResumed).toHaveBeenCalledTimes(1);
    expect(t.b.summary()).toEqual([{ world: "Mundo 99", running: ["nBuilder", "nFarmer"] }]);
  });
  it("o que foi parado não volta, nem noutro mundo, nem com a opção desligada", async () => {
    const a = game(["Farmer"]), s = setup(); s.b.track(a.page, KEY); await s.b.poll();
    const other = game(), t = setup(); t.b.track(other.page, "pt.tribalwars2.com/pt98/1"); await t.b.poll(); expect(other.g.resumed).toEqual([]);
    await s.b.stopAll(); expect(s.b.summary()[0].running).toEqual([]);
    const b = game(), u = setup(); u.b.track(b.page, KEY); await u.b.poll(); expect(b.g.resumed).toEqual([]);
    const c = game(["Farmer"]), v = setup(); v.b.track(c.page, KEY); await v.b.poll();
    const d = game(), w = setup({ resume: false }); w.b.track(d.page, KEY); await w.b.poll(); expect(d.g.resumed).toEqual([]);
  });
  it("a pausa do horário também conta como ligado", async () => {
    const a = game(), s = setup(); a.g.paused = ["Farmer"]; s.b.track(a.page, KEY); await s.b.poll();
    const b = game(), t = setup(); t.b.track(b.page, KEY); await t.b.poll(); expect(b.g.resumed).toEqual([["Farmer"]]);
  });
  it("cada ataque avisa uma vez, também os que chegam ao abrir", async () => {
    const a = game(["Alerts"]), s = setup(); s.b.track(a.page, KEY); a.g.events = [{ noble: true, title: "Nobre", body: "x" }];
    await s.b.poll(); await s.b.poll(); expect(s.onEvent.mock.calls).toEqual([["Mundo 99", { type: "attack", noble: true, title: "Nobre", body: "x" }]]); expect(s.onConnection).toHaveBeenLastCalledWith(a.page.id, 0, false);
  });
  it("uma cópia por dia, só as últimas 14, e um resumo por dia à hora certa", async () => {
    const a = game(), s = setup(); s.b.track(a.page, KEY);
    await s.b.poll(); expect(s.onSummary).not.toHaveBeenCalled();
    for (let d = 5; d < 25; d++) { clock = new Date(2027, 0, d, 22); await s.b.poll(); await s.b.poll(); }
    expect(s.onSummary).toHaveBeenCalledTimes(20);
    const copies = fs.readdirSync(path.join(dir, "copias")).sort();
    expect(copies.length).toBe(14); expect(copies.at(-1)).toBe("pt99-2027-01-24.json");
    expect(fs.readFileSync(path.join(dir, "copias", copies[0]), "utf8")).toBe('{"app":"x"}');
  });
  it("não aceita lixo vindo da página", async () => {
    for (const raw of [null, 1, "x", "{}", '{"world":{"id":"../x"}}']) expect(readStatus(raw)).toBeNull();
    expect(readStatus('{"world":{"id":"pt1"},"running":[{"label":"a\\");x("},{"label":"Farmer"}],"events":"x"}')).toEqual({ world: { id: "pt1", name: "pt1" }, running: [{ label: "Farmer", name: "Farmer" }], paused: [], events: [], offline: 0, kicked: false });
    expect(readStatus('{"world":{"id":"pt1"},"offline":200,"kicked":1,"events":[{"type":"full","title":"a"},{"type":"x","title":"b"}]}')).toMatchObject({ offline: 200, kicked: false, events: [{ type: "full" }, { type: "attack" }] });
    const a = game(), s = setup(); s.b.track(a.page, KEY); await s.b.poll(); a.g.gone = true; await s.b.poll(); expect(s.b.summary()).toEqual([]);
  });
  it("resumo legível", () => { expect(summaryText({ points: 10, pointsChange: 5, troopsChange: null, farm: 0, built: 1 })).toBe("Farm nas últimas 24 h: 0 recursos\nConstruções: 1\nPontos: 10 (+5 desde a véspera)"); });
});

describe("Discord", () => {
  it("só envia o que foi escolhido", () => {
    const events = [{ type: "attack", noble: false }, { type: "attack", noble: true }, { type: "full", noble: false }, { type: "stopped", noble: false }] as const;
    const sent = (o: object) => events.map(e => (wantsEvent(readDiscord(o), e) ? 1 : 0)).join("");
    expect([sent({}), sent({ attacks: "nobles" }), sent({ attacks: "none", full: true, stopped: false }), sent({ attacks: "x", full: "sim" })]).toEqual(["1101", "0101", "0010", "1101"]);
  });
  const url = `https://discord.com/api/webhooks/123456789/${"a".repeat(60)}`;
  it("só aceita webhooks do Discord", () => {
    expect(validWebhook(` ${url}?wait=1 `)).toBe(url);
    for (const bad of [url.replace("discord.com", "discord.com.mau.pt"), url.replace("https", "http"), "https://discord.com/", url.replace("//", "//x@mau.pt/"), null]) expect(validWebhook(bad)).toBeNull();
  });
  it("não deixa mencionar ninguém e aguenta falhas", async () => {
    const post = vi.fn((_u: string, _i: { body: string }) => Promise.resolve({ ok: true, status: 204 }));
    expect(await sendDiscord(post, url, "Ataque", "@everyone [x](http://y)")).toBe(true);
    const body = JSON.parse(post.mock.calls[0][1].body) as { content: string; allowed_mentions: unknown };
    expect(body.allowed_mentions).toEqual({ parse: [] }); expect(body.content).toContain("\\@everyone \\[x\\]");
    expect(await sendDiscord(() => Promise.reject(new Error("rede")), url, "a", "b")).toBe(false);
  });
});
