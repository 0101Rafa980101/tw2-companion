import { describe, expect, it } from "vitest";
import { BUILDINGS, buildingCost } from "../src/lib/game";
import { DEFAULT_SETTINGS, emptyState, upcomingEvents } from "../src/lib/store";
import type { Incoming, Village } from "../src/lib/store";
import { claimCommands, conquestChance, coordinated, decodeShare, encodeShare, fakeHint, fakes, goalEta, lanes, stockNow, supporters, supportRequest, todo, weekly } from "../src/lib/planning";
import { HOUR, MINUTE } from "../src/lib/time";

const NOW = new Date(2026, 11, 23, 12).getTime();
const village = (id: string, x: number, y: number, extra: Partial<Village> = {}): Village => ({ id, name: id, x, y, production: { wood: 0, clay: 0, iron: 0 }, capacity: 0, ...extra });
const incoming = (id: string, to: [number, number], from: [number, number] | null, at: number): Incoming =>
  ({ id, to: { x: to[0], y: to[1] }, from: from && { x: from[0], y: from[1] }, seenAt: NOW, arriveAt: at, note: "", checks: [false], resolved: false });

describe("dados oficiais", () => {
  it("tem 17 edifícios e custos certos", () => {
    expect(BUILDINGS).toHaveLength(17);
    expect(BUILDINGS.find(b => b.name === "Ponto de Encontro")?.max).toBe(5);
    expect(buildingCost("Academia", 1)).toEqual({ wood: 60000, clay: 75000, iron: 60000, food: 80, seconds: 36000 });
    expect(buildingCost("Academia", 2)).toBeNull();
  });
});

describe("operações", () => {
  it("ataque coordenado chega com os intervalos pedidos", () => {
    const list = coordinated({ x: 510, y: 500 }, NOW + 10 * HOUR, [
      { village: village("a", 500, 500), type: "attack", army: { ram: 1 }, offset: 0 }, { village: village("b", 505, 500), type: "noble", army: { noble: 1 }, offset: 200 },
      { village: village("c", 1, 1), type: "attack", army: {}, offset: 0 }
    ], DEFAULT_SETTINGS);
    expect(list).toHaveLength(2);
    expect(list.map(c => c.arriveAt).sort()).toEqual([NOW + 10 * HOUR, NOW + 10 * HOUR + 200]);
    expect(list[0].from.x).toBe(500);
  });
  it("fakes: respeita o limite por aldeia e a janela de envio", () => {
    const targets = Array.from({ length: 5 }, (_, i) => ({ x: 520 + i, y: 500 }));
    const { commands, skipped } = fakes([village("a", 500, 500), village("b", 510, 500)], targets, { ram: 1 }, NOW, NOW + HOUR, 2, DEFAULT_SETTINGS);
    expect(commands).toHaveLength(4);
    expect(skipped).toHaveLength(1);
    for (const c of commands) { expect(c.arriveAt - c.travel).toBeGreaterThanOrEqual(NOW); expect(c.arriveAt - c.travel).toBeLessThanOrEqual(NOW + HOUR); }
    expect(new Set(commands.map(c => c.arriveAt - c.travel)).size).toBe(4);
  });
  it("probabilidade de conquista", () => {
    expect(conquestChance(100, 2)).toBe(0);
    expect(conquestChance(100, 5)).toBeCloseTo(1, 10);
    expect(conquestChance(35, 1)).toBeCloseTo(1 / 16, 10);
    expect(conquestChance(100, 3)).toBeGreaterThan(0);
    expect(conquestChance(100, 4)).toBeGreaterThan(conquestChance(100, 3));
  });
});

describe("defesa", () => {
  it("assinala possíveis fakes só com 3 aldeias diferentes", () => {
    const all = [incoming("1", [1, 1], [9, 9], NOW + HOUR), incoming("2", [2, 2], [9, 9], NOW + HOUR), incoming("3", [3, 3], [9, 9], NOW + HOUR + MINUTE)];
    expect(fakeHint(all[0], all)).toBe(3);
    expect(fakeHint(all[0], all.slice(0, 2))).toBe(0);
    expect(fakeHint(incoming("x", [1, 1], null, NOW), all)).toBe(0);
  });
  it("agrupa por aldeia e deteta comboios", () => {
    const l = lanes([incoming("b", [1, 1], null, NOW + 1200), incoming("a", [1, 1], null, NOW + 1000), incoming("c", [2, 2], null, NOW)]);
    const one = l.find(x => x.key === "1|1")!;
    expect(one.items.map(i => i.id)).toEqual(["a", "b"]);
    expect(one).toMatchObject({ train: true, gaps: [{ from: NOW + 1000, to: NOW + 1200 }] });
  });
  it("apoio só inclui quem chega a tempo", () => {
    const i = incoming("1", [500, 500], null, NOW + 100 * MINUTE);
    const s = supporters(i, [village("alvo", 500, 500), village("perto", 507, 500), village("longe", 550, 500)], DEFAULT_SETTINGS, NOW);
    expect(s.map(x => x.village.id)).toEqual(["perto"]);
    expect(s[0].units.map(u => u.unit.id)).toEqual(["heavy", "spear", "archer"]);
    expect(supportRequest({ x: 500, y: 500 }, [i], "500 lanceiros", NOW)).toContain("(500|500)");
  });
});

describe("economia", () => {
  const v = village("v", 1, 1, { stock: { wood: 100, clay: 900, iron: 0, at: NOW }, production: { wood: 100, clay: 100, iron: 0 }, capacity: 1000 });
  it("soma produção até à capacidade", () => {
    expect(stockNow(v, NOW + 2 * HOUR)).toEqual({ wood: 300, clay: 1000, iron: 0 });
  });
  it("calcula quando uma meta fica paga, e quando é impossível", () => {
    expect(goalEta(v, { wood: 500, clay: 100, iron: 0 }, NOW)).toMatchObject({ state: "wait", at: NOW + 4 * HOUR });
    expect(goalEta(v, { wood: 100, clay: 0, iron: 0 }, NOW)).toEqual({ state: "ready" });
    expect(goalEta(v, { wood: 5000, clay: 0, iron: 0 }, NOW)).toMatchObject({ state: "impossible" });
    expect(goalEta(v, { wood: 0, clay: 0, iron: 5 }, NOW)).toMatchObject({ state: "impossible" });
  });
  it("avisa quando o armazém enche", () => {
    const s = { ...emptyState(), villages: [v] };
    expect(upcomingEvents(s, NOW)[0]).toMatchObject({ at: NOW + HOUR, module: "market" });
  });
});

describe("diário e partilha", () => {
  it("agrupa por semana de segunda a domingo", () => {
    const r = (d: number, loot: number) => ({ id: `${d}`, at: new Date(2026, 11, d, 1).getTime(), kind: "farm" as const, where: null, loot, lost: 1, killed: 2, note: "" });
    const w = weekly([r(21, 10), r(23, 5), r(20, 7)], NOW, 2);
    expect(w.map(x => x.loot)).toEqual([7, 15]);
    expect(new Date(w[1].start).getDay()).toBe(1);
  });
  it("código de partilha faz ida e volta, com acentos, e limpa dados privados", () => {
    const s = emptyState();
    s.players.push({ id: "p", name: "João ⚔", tribe: "GRW", relation: "enemy", villages: [{ x: 1, y: 2 }], note: "segredo" });
    s.commands.push({ id: "c", type: "fake", from: { x: 1, y: 1 }, to: { x: 2, y: 2 }, army: { ram: 1 }, travel: 1000, arriveAt: NOW, note: "", sent: true, player: "Ana" });
    const code = encodeShare(s);
    const back = decodeShare(`Plano: ${code.slice(0, 40)}\n${code.slice(40)}`);
    expect(back.players[0]).toMatchObject({ name: "João ⚔", note: "" });
    expect(back.commands[0]).toMatchObject({ player: "Ana", sent: false, army: { ram: 1 } });
    expect(back.commands[0].id).not.toBe("c");
    expect(() => decodeShare("olá")).toThrow();
    expect(() => decodeShare("TW2C1:abcd")).toThrow();
  });
});

describe("o que faço agora", () => {
  it("ordena por urgência e só sugere uma construção por aldeia", () => {
    const s = emptyState();
    s.villages.push(village("v", 1, 1));
    for (const level of [1, 2]) s.tasks.push({ id: `t${level}`, building: "Muralha", level, villageId: "v", done: false });
    s.targets.push({ id: "f", x: 5, y: 5, name: "", note: "", army: {} });
    s.commands.push({ id: "c", type: "attack", from: { x: 1, y: 1 }, to: { x: 2, y: 2 }, army: {}, travel: HOUR, arriveAt: NOW + HOUR + MINUTE, note: "", sent: false, player: "" });
    s.incomings.push(incoming("i", [1, 1], null, NOW + 3 * HOUR));
    expect(todo(s, NOW).map(t => t.key)).toEqual(["c", "i", "t1", "farm"]);
  });
  it("não sugere começar uma obra se outra mais abaixo já está a decorrer", () => {
    const s = emptyState();
    s.tasks.push({ id: "a", building: "Muralha", level: 1, villageId: "v", done: false }, { id: "b", building: "Quartel", level: 2, villageId: "v", done: false, endsAt: NOW + HOUR });
    expect(todo(s, NOW)).toEqual([]);
  });
  it("comandos partilhados só ficam teus quando dizes quem és", () => {
    const c = (id: string, player: string, at = NOW + HOUR) => ({ id, type: "attack" as const, from: { x: 1, y: Number(id) }, to: { x: 2, y: 2 }, army: {}, travel: 1000, arriveAt: at, note: "", sent: false, player });
    const list = [c("1", "Ana"), c("2", ""), c("3", "Ana", NOW - 1)];
    expect(claimCommands(list, "Ana", [], NOW).map(x => [x.id, x.player])).toEqual([["1", ""]]);
    expect(claimCommands(list, "", [], NOW).map(x => x.player)).toEqual(["Ana", "Sem nome"]);
    expect(claimCommands(list, "Ana", [c("1", "")], NOW)).toEqual([]);
  });
});
