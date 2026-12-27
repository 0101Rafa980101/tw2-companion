import { describe, expect, it } from "vitest";
import { UNITS, armyTotals, barbarianMs, balance, distance, extractCoords, parseCoords, possibleUnits, slowest, travelMs } from "../src/lib/game";
import { dueAlarms, DEFAULT_PREFS, emptyRoot, emptyState, gameLink, gameOrigin, isQuiet, loadRoot, migrateV03, parseBackup, sanitize, STORAGE_KEY, V04_KEY } from "../src/lib/store";
import { duration, fromInput, parseDuration, toInput } from "../src/lib/time";

const speeds = { worldSpeed: 1, unitSpeed: 1 };
const storage = (data: Record<string, string>) => ({ data, getItem: (k: string) => data[k] ?? null, setItem: (k: string, v: string) => { data[k] = v; } });

describe("coordenadas", () => {
  it("aceita os formatos habituais e rejeita lixo", () => {
    for (const s of ["501|498", " 501 | 498 ", "501,498", "(501|498)", "501 498"]) expect(parseCoords(s)).toEqual({ x: 501, y: 498 });
    for (const s of ["", "abc", "501", "5011|498", "501|4988", "1|2|3"]) expect(parseCoords(s)).toBeNull();
  });
  it("extrai coordenadas de texto colado sem repetir", () => {
    expect(extractCoords("Aldeia (501|498) K44\n502|497, 501|498 e 12345|678")).toEqual([{ x: 501, y: 498 }, { x: 502, y: 497 }]);
  });
});

describe("distância", () => {
  it("todos os 6 vizinhos hexagonais ficam a 1 campo, em linhas pares e ímpares", () => {
    const even = [[1, 0], [-1, 0], [0, 1], [-1, 1], [0, -1], [-1, -1]];
    const odd = [[1, 0], [-1, 0], [0, 1], [1, 1], [0, -1], [1, -1]];
    for (const [y, steps] of [[500, even], [501, odd]] as const)
      for (const [dx, dy] of steps) expect(distance({ x: 500, y }, { x: 500 + dx, y: y + dy })).toBeCloseTo(1, 10);
  });
  it("é simétrica e tem modo quadrado", () => {
    const a = { x: 500, y: 501 }, b = { x: 507, y: 488 };
    expect(distance(a, b)).toBeCloseTo(distance(b, a), 10);
    expect(distance({ x: 0, y: 0 }, { x: 3, y: 4 }, "square")).toBe(5);
  });
});

describe("tropas", () => {
  it("usa a unidade mais lenta e aplica as velocidades do mundo", () => {
    expect(slowest({ light: 100, ram: 5 })?.id).toBe("ram");
    expect(slowest({})).toBeNull();
    expect(travelMs(10, 8, speeds)).toBe(80 * 60000);
    expect(travelMs(10, 8, { worldSpeed: 2, unitSpeed: 0.5 })).toBe(80 * 60000);
    expect(travelMs(10, 8, { worldSpeed: 2, unitSpeed: 1 })).toBe(40 * 60000);
  });
  // Valores lidos no jogo, a partir de 506|512.
  it("dá os mesmos tempos que o jogo", () => {
    const s = { ...speeds, barbarianSpeed: 2 }, home = { x: 506, y: 512 };
    const toPlayer = distance(home, { x: 504, y: 513 }), toBarbarian = distance(home, { x: 505, y: 510 });
    const game = { light: 831, heavy: 935, spear: 1454, sword: 1870, ram: 2494, noble: 3637, trebuchet: 5196 };
    for (const [id, seconds] of Object.entries(game)) expect(travelMs(toPlayer, UNITS.find(u => u.id === id)!.speed, s)).toBe(seconds * 1000);
    const attack = { paladin: 480, heavy: 540, axe: 840, sword: 1080, catapult: 1440, noble: 4200, trebuchet: 3000 };
    for (const [id, seconds] of Object.entries(attack)) expect(barbarianMs(toBarbarian, { [id]: 1 }, s)).toBe(seconds * 1000);
    expect(barbarianMs(toBarbarian, { noble: 1, trebuchet: 1 }, s)).toBe(4200 * 1000);
  });
  it("soma custos e saque", () => {
    expect(armyTotals({ spear: 10, light: 2 })).toMatchObject({ count: 12, wood: 750, clay: 500, iron: 700, food: 18, load: 350 });
  });
  it("identifica unidades possíveis de um ataque", () => {
    const ids = possibleUnits(10, 200 * 60000, speeds).map(e => e.unit.id);
    expect(ids[0]).toMatch(/ram|catapult/);
    expect(ids).toContain("noble");
    expect(ids).not.toContain("spear");
    expect(possibleUnits(10, 0, speeds)).toHaveLength(UNITS.length);
  });
});

describe("mercado", () => {
  it("equilibra recursos sem criar nem perder nada", () => {
    const { target, trades } = balance({ wood: 9000, clay: 0, iron: 0 }, 1000);
    expect(target).toBe(3000);
    expect(trades).toEqual([
      { give: "wood", get: "clay", amount: 3000, merchants: 3 }, { give: "wood", get: "iron", amount: 3000, merchants: 3 }
    ]);
    expect(balance({ wood: 5, clay: 5, iron: 5 }, 1000).trades).toEqual([]);
  });
});

describe("tempo", () => {
  it("formata e lê durações", () => {
    expect(duration(93784000)).toBe("1d 02:03:04");
    expect(parseDuration("1d 02:03:04")).toBe(93784000);
    expect(parseDuration("1:23:45")).toBe(5025000);
    expect(parseDuration("83:45")).toBe(5025000);
    for (const s of ["", "12", "1:99:00", "1:00:75"]) expect(parseDuration(s)).toBeNull();
  });
  it("datetime-local faz ida e volta", () => {
    const ts = new Date(2026, 11, 23, 9, 5, 7).getTime();
    expect(fromInput(toInput(ts))).toBe(ts);
    expect(fromInput("")).toBeNull();
  });
});

describe("dados guardados", () => {
  it("migra a v0.3: remove exemplos e mantém o que é do jogador", () => {
    const root = migrateV03(storage({
      "tw2.targets": JSON.stringify([
        { id: 1, name: "Aldeia abandonada", coords: "498|501", distance: "3.2 campos", troops: "10 lanceiros" },
        { id: 9, name: "Novo alvo", coords: "510|511", distance: "Por calcular", troops: "A definir" },
        { id: 10, name: "Novo alvo", coords: "perto do lago", troops: "A definir" }]),
      "tw2.tasks": JSON.stringify([{ id: 1, name: "Quartel", level: 18, village: "x" }, { id: 8, name: "Muralha", level: 1, village: "x" }]),
      "tw2.launchGameOnStart": "false"
    }));
    const s = root.worlds[0].state;
    expect(s.targets).toHaveLength(1);
    expect(s.targets[0]).toMatchObject({ x: 510, y: 511, note: "" });
    expect(s.notes).toContain("perto do lago");
    expect(s.tasks.map(t => t.building)).toEqual(["Muralha"]);
    expect(root.prefs.openGameOnStart).toBe(false);
  });
  it("guarda uma cópia quando os dados estão corrompidos", () => {
    const st = storage({ [STORAGE_KEY]: "{oops" });
    expect(loadRoot(st).worlds[0].state).toEqual(emptyState());
    expect(st.data[`${STORAGE_KEY}.corrompido`]).toBe("{oops");
  });
  it("migra a v0.4 para um mundo, com as preferências antigas", () => {
    const old = { ...emptyState(), notes: "n", settings: { worldSpeed: 2, unitSpeed: 1, alarmLead: 7, sound: false, openGameOnStart: false } };
    const root = loadRoot(storage({ [V04_KEY]: JSON.stringify(old) }));
    expect(root.worlds).toHaveLength(1);
    expect(root.worlds[0].state).toMatchObject({ notes: "n", settings: { worldSpeed: 2 } });
    expect(root.prefs).toMatchObject({ alarmLead: 7, sound: false, openGameOnStart: false });
  });
  it("guarda só o servidor do jogo e recusa outros endereços", () => {
    expect(gameLink("https://pt.tribalwars2.com/game.php?token=abc&world=pt99&character_id=12#x")).toBe("https://pt.tribalwars2.com/game.php?world=pt99&character_id=12");
    for (const bad of ["https://pt.tribalwars2.com/", "https://tribalwars2.com.evil.pt/game.php?world=pt99&character_id=1", "https://pt.tribalwars2.com/game.php?world=<x>&character_id=1", null]) expect(gameLink(bad)).toBeUndefined();
    expect(gameOrigin("https://pt.tribalwars2.com/game.php?token=abc")).toBe("https://pt.tribalwars2.com/");
    for (const bad of ["https://tribalwars2.com.evil.pt/", "javascript:alert(1)", null]) expect(gameOrigin(bad)).toBe("https://www.tribalwars2.com/");
  });
  it("horário de silêncio atravessa a meia-noite", () => {
    const at = (h: number) => new Date(2026, 0, 1, h).getTime();
    const p = { ...DEFAULT_PREFS, quiet: true };
    expect([22, 23, 3, 8].map(h => isQuiet(p, at(h)))).toEqual([false, true, true, false]);
    expect(isQuiet(DEFAULT_PREFS, at(3))).toBe(false);
  });
  it("descarta entradas inválidas e corrige valores fora dos limites", () => {
    const s = sanitize({
      villages: [{ id: "a", name: "A", x: 1, y: 2 }, { x: 1 }, null], tasks: [{ building: "Muralha", level: 99 }],
      targets: [{ x: 5, y: 5, army: { spear: -4, light: 3, hack: 1 } }], settings: { worldSpeed: 0 }
    });
    expect(s.villages).toHaveLength(1);
    expect(s.tasks[0].level).toBe(1);
    expect(s.targets[0].army).toEqual({ light: 3 });
    expect(s.settings).toMatchObject({ worldSpeed: 1 });
  });
  it("cópia de segurança faz ida e volta e recusa outros ficheiros", () => {
    const s = emptyRoot();
    s.worlds[0].state.villages.push({ id: "v", name: "Capital", x: 500, y: 500, production: { wood: 1, clay: 2, iron: 3 }, capacity: 1000 });
    expect(parseBackup(JSON.stringify(s))).toEqual(s);
    expect(parseBackup(JSON.stringify({ ...emptyState(), notes: "olá" })).worlds[0].state.notes).toBe("olá");
    expect(() => parseBackup("{}")).toThrow();
    expect(() => parseBackup("nada")).toThrow();
  });
});

describe("alarmes", () => {
  it("toca antes e no momento, uma vez cada, e nunca para comandos enviados", () => {
    const s = emptyState();
    const launch = 1_000_000_000;
    s.commands.push({ id: "c", type: "attack", from: { x: 1, y: 1 }, to: { x: 2, y: 2 }, army: {}, travel: 60000, arriveAt: launch + 60000, note: "", sent: false, player: "" });
    const fired = new Set<string>();
    expect(dueAlarms(s, DEFAULT_PREFS, launch - 121000, fired)).toHaveLength(0);
    const early = dueAlarms(s, DEFAULT_PREFS, launch - 119000, fired);
    expect(early).toMatchObject([{ early: true }]);
    fired.add(early[0].id);
    expect(dueAlarms(s, DEFAULT_PREFS, launch - 60000, fired)).toHaveLength(0);
    const now = dueAlarms(s, DEFAULT_PREFS, launch + 500, fired);
    expect(now).toMatchObject([{ early: false }]);
    fired.add(now[0].id);
    expect(dueAlarms(s, DEFAULT_PREFS, launch + 1500, fired)).toHaveLength(0);
    expect(dueAlarms(s, DEFAULT_PREFS, launch + 60000, new Set())).toHaveLength(0);
    s.commands[0].sent = true;
    expect(dueAlarms(s, DEFAULT_PREFS, launch - 60000, new Set())).toHaveLength(0);
  });
  it("respeita o interruptor do módulo e avisa quando um temporizador acaba", () => {
    const s = emptyState();
    s.tasks.push({ id: "t", building: "Muralha", level: 5, villageId: "", done: false, endsAt: 1_000_000 });
    expect(dueAlarms(s, DEFAULT_PREFS, 999_000, new Set())).toHaveLength(0);
    expect(dueAlarms(s, DEFAULT_PREFS, 1_000_100, new Set())).toMatchObject([{ early: false, event: { module: "builder" } }]);
    s.reminders.builder = false;
    expect(dueAlarms(s, DEFAULT_PREFS, 1_000_100, new Set())).toHaveLength(0);
  });
});
