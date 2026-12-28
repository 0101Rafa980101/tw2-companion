import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createBridge, readStatus, summaryText, weeklyText } from "../electron/bridge";
import { createNotices } from "../electron/notices";
import { sendDiscord, validWebhook } from "../electron/discord";
import { channels, isQuiet, readWarnings } from "../electron/warnings";

const KEY = "pt.tribalwars2.com/pt99/1";
let dir = "", ids = 0, clock = new Date(2027, 0, 5, 12);
beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), "tw2-br-")); clock = new Date(2027, 0, 5, 12); });

/** Um mundo a fingir, com as mesmas funções que a Estratega TW2 dá à aplicação. */
function game(on: string[] = [], ready = true) {
  const g = { on, events: [] as unknown[], paused: [] as string[], ready, gone: false, resumed: [] as string[][], week: null as object | null, asked: 0 };
  const api = {
    poll: () => ({ world: { id: "pt99", name: "Mundo 99" }, running: g.on.map(label => ({ label, name: `n${label}` })), paused: g.paused, events: g.events.splice(0) }),
    getWeekly: () => { g.asked++; return g.week; }, setModule: (l: string, on: boolean) => { if (l !== "Farmer") return false; g.on = on ? [l] : []; return true; },
    stopAll: () => { g.on = []; }, backup: () => '{"app":"x"}',
    resume: (l: string[]) => { g.resumed.push(l); const s = l.filter(x => !g.on.includes(x)); g.on = [...g.on, ...s]; return s; },
    getSummary: () => ({ points: 1500, pointsChange: 100, troopsChange: -20, farm: 90000, built: 4 })
  };
  const page = { id: ++ids, isDestroyed: () => g.gone, executeJavaScript: (code: string) => Promise.resolve(new Function("window", `return ${code}`)(g.ready ? { estrategaTW2: api } : {}) as unknown) };
  return { g, page };
}
const setup = (o = {}) => {
  const calls = { onStatus: vi.fn(), onEvent: vi.fn(), onConnection: vi.fn(), onSummary: vi.fn(), onWorld: vi.fn(), onResumed: vi.fn(), onWeekly: vi.fn() };
  return { ...calls, b: createBridge({ dir, now: () => clock, options: () => ({ resume: true, summary: true, summaryHour: 22, ...o }), ...calls }) };
};

describe("ligação à Estratega TW2", () => {
  it("volta a ligar o que estava ligado, mesmo depois de reabrir a aplicação", async () => {
    const a = game(["Farmer", "Builder"]), s = setup(); s.b.track(a.page, KEY); await s.b.poll();
    expect(a.g.resumed).toEqual([]); expect(s.onWorld).toHaveBeenCalledWith(a.page.id, "Mundo 99");
    const b = game([], false), t = setup(); t.b.track(b.page, KEY); await t.b.poll(); expect(b.g.resumed).toEqual([]);
    b.g.ready = true; await t.b.poll(); await t.b.poll();
    expect(b.g.resumed).toEqual([["Builder", "Farmer"]]); expect(t.onResumed).toHaveBeenCalledTimes(1);
    expect(t.b.summary()).toMatchObject([{ world: "Mundo 99", running: ["nBuilder", "nFarmer"], attacks: 0 }]);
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
    expect(readStatus('{"world":{"id":"pt1"},"running":[{"label":"a\\");x("},{"label":"Farmer"}],"events":"x"}')).toEqual({ world: { id: "pt1", name: "pt1" }, running: [{ label: "Farmer", name: "Farmer" }], paused: [], events: [], offline: 0, kicked: false, attacks: 0, nobles: 0, arrive: 0 });
    expect(readStatus('{"world":{"id":"pt1"},"offline":200,"kicked":1,"events":[{"type":"full","title":"a"},{"type":"x","title":"b"}]}')).toMatchObject({ offline: 200, kicked: false, events: [{ type: "full" }, { type: "info" }] });
    const a = game(), s = setup(); s.b.track(a.page, KEY); await s.b.poll(); a.g.gone = true; await s.b.poll(); expect(s.b.summary()).toEqual([]);
  });
  it("resumo legível", () => { expect(summaryText({ points: 10, pointsChange: 5, troopsChange: null, farm: 0, built: 1 })).toBe("Farm nas últimas 24 h: 0 recursos\nConstruções: 1\nPontos: 10 (+5 desde a véspera)"); });
});

describe("Discord", () => {
  it("só envia o que foi escolhido, e o silêncio só deixa passar o urgente", () => {
    const events = [{ kind: "attack" }, { kind: "attack", noble: true }, { kind: "full" }, { kind: "stopped" }, { kind: "session" }, { kind: "update" }] as const;
    const sent = (o: object, to: "pc" | "discord" = "discord", hour = 12) => events.map(e => (channels(readWarnings(o), e, hour)[to] ? 1 : 0)).join("");
    expect([sent({}), sent({ discord: { attacks: "nobles" } }), sent({ discord: { attacks: "none", full: true, stopped: false } }), sent({ discord: { attacks: "x", full: "sim" } })]).toEqual(["110110", "010110", "001010", "110110"]);
    expect([sent({}, "pc"), sent({ pc: { full: false } }, "pc")]).toEqual(["001111", "000111"]);
    const quiet = { quiet: { on: true, from: 23, to: 8 } }; expect([sent(quiet, "discord", 3), sent(quiet, "pc", 23), sent(quiet, "discord", 8)]).toEqual(["010010", "000010", "110110"]);
    expect([isQuiet({ on: true, from: 9, to: 17 }, 12), isQuiet({ on: true, from: 9, to: 17 }, 17), isQuiet({ on: false, from: 0, to: 0 }, 1)]).toEqual([true, false, false]);
    expect(readWarnings({ quiet: { on: 1, from: 99, to: "x" }, nobleAlarm: "não" })).toMatchObject({ quiet: { on: false, from: 23, to: 8 }, nobleAlarm: true });
  });
  const url = `https://discord.com/api/webhooks/123456789/${"a".repeat(60)}`;
  it("só aceita webhooks do Discord", () => {
    expect(validWebhook(` ${url}?wait=1 `)).toBe(url);
    for (const bad of [url.replace("discord.com", "discord.com.mau.pt"), url.replace("https", "http"), "https://discord.com/", url.replace("//", "//x@mau.pt/"), null]) expect(validWebhook(bad)).toBeNull();
  });
  it("não deixa mencionar ninguém e aguenta falhas", async () => {
    const post = vi.fn((_u: string, _i: { body: string }) => Promise.resolve({ ok: true, status: 204 }));
    expect(await sendDiscord(post, url, "Ataque", "@everyone [x](http://y)")).toBe(true);
    const read = (i: number) => JSON.parse(post.mock.calls[i][1].body) as { content: string; embeds: { description: string }[]; allowed_mentions: unknown };
    const body = read(0);
    expect(body.allowed_mentions).toEqual({ parse: [] }); expect(body.embeds[0].description).toContain("\\@everyone \\[x\\]"); expect(body.content).toBe("**Ataque**");
    await sendDiscord(post, url, "Nobre", "x", { mention: true }); expect(read(1)).toMatchObject({ content: "@everyone **Nobre**", allowed_mentions: { parse: ["everyone"] } });
    await sendDiscord(post, url, "Abre", "x", { link: "http://100.70.0.1:48722/#a_b-c__d" }); expect(read(2).content).toBe("**Abre**\n<http://100.70.0.1:48722/#a_b-c__d>");
    expect(await sendDiscord(() => Promise.reject(new Error("rede")), url, "a", "b")).toBe(false);
  });
});

describe("relatório da semana e partes", () => {
  const week = { id: "x", from: "28/12", to: "03/01", farm: 1200, farmBefore: 1000, points: 50, pointsBefore: 0, troops: -5, best: "R01", bestPoints: 40, battles: 2, killed: 30, lost: 10, late: ["R1: Muralha 5"] };
  it("uma vez por semana, só depois das 9 de segunda, sem insistir quando ainda não há dados", async () => {
    const a = game(), s = setup({ weekly: true }); s.b.track(a.page, KEY);
    clock = new Date(2027, 0, 4, 8); await s.b.poll(); expect(a.g.asked).toBe(0);
    clock = new Date(2027, 0, 4, 9); await s.b.poll(); await s.b.poll(); expect(a.g.asked).toBe(1); expect(s.onWeekly).not.toHaveBeenCalled();
    a.g.week = week; clock = new Date(2027, 0, 4, 11); await s.b.poll(); clock = new Date(2027, 0, 8, 11); await s.b.poll(); expect(s.onWeekly).toHaveBeenCalledTimes(1);
    expect(s.onWeekly.mock.calls[0].slice(0, 2)).toEqual(["Mundo 99", "28/12 a 03/01"]);
    const t = setup({ weekly: true }), b = game(); b.g.week = week; t.b.track(b.page, KEY); await t.b.poll(); expect(t.onWeekly).not.toHaveBeenCalled();
    clock = new Date(2027, 0, 13, 7); await t.b.poll(); expect(t.onWeekly).toHaveBeenCalledTimes(1);
  });
  it("texto do relatório", () => {
    const text = weeklyText(week); expect(text).toContain("(+20% que na semana anterior)"); expect(text).toContain("(0 na semana anterior)"); expect(text).toContain("Metas atrasadas: R1: Muralha 5");
    expect(weeklyText({ ...week, farmBefore: null, best: "", battles: 0, late: [] }).split("\n")).toHaveLength(3);
  });
  it("liga e desliga uma parte, e recusa pedidos estranhos", async () => {
    const a = game(), s = setup(); s.b.track(a.page, KEY); await s.b.poll(); const id = a.page.id;
    expect(await s.b.turn({ id, label: "Farmer", on: true })).toBe(true); expect(s.b.summary()[0].running).toEqual(["nFarmer"]);
    expect(await s.b.turn({ id, label: "Farmer", on: false })).toBe(true); expect(a.g.on).toEqual([]);
    for (const bad of [null, {}, { id: -1, label: "Farmer", on: true }, { id, label: 'x");alert(1)//', on: true }, { id, label: "Farmer", on: "sim" }, { id, label: "Nada", on: true }]) expect(await s.b.turn(bad)).toBe(false);
  });
});

describe("central de avisos", () => {
  const add = (title: string) => ({ kind: "full" as const, noble: false, world: "M", title, body: "" });
  it("guarda, conta os que faltam ler e aguenta um ficheiro estragado", () => {
    const file = path.join(dir, "avisos.json"), onChange = vi.fn(), n = createNotices({ file, now: () => 5, onChange });
    n.add(add("a")); n.add(add("b")); expect(n.get()).toMatchObject({ unread: 2, list: [{ title: "b" }, { title: "a", at: 5 }] });
    n.read(); n.read(); expect(onChange).toHaveBeenCalledTimes(3); n.add(add("c"));
    const again = createNotices({ file, onChange }); expect(again.get().unread).toBe(1); expect(again.get().list).toHaveLength(3);
    again.clear(); again.add(add("d")); expect(createNotices({ file, onChange }).get()).toMatchObject({ unread: 1, list: [{ title: "d" }] });
    for (let i = 0; i < 200; i++) again.add(add(String(i))); expect(again.get().list).toHaveLength(150);
    for (const bad of ["{", "null", '{"list":[null,{"id":1,"at":2,"kind":"x"}]}']) { fs.writeFileSync(file, bad); expect(createNotices({ file, onChange }).get()).toEqual({ list: [], unread: 0 }); }
  });
});
