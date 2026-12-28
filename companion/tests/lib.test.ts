import { describe, expect, it } from "vitest";
import { DEFAULT_PREFS, STORAGE_KEY, V04_KEY, emptyRoot, gameLink, gameOrigin, loadRoot, parseBackup, sanitizeRoot } from "../src/lib/store";

const storage = (data: Record<string, string>) => ({ data, getItem: (k: string) => data[k] ?? null, setItem: (k: string, v: string) => { data[k] = v; } });
/** Dados como a 0.8 os guardava. */
const old = {
  version: 2, active: "b",
  worlds: [{ id: "a", name: "A", state: { version: 1, villages: [], notes: "" } }, { id: "b", name: "B", gameId: "pt99", state: { version: 1, villages: [{ id: "v", name: "Aldeia", x: 1, y: 2 }], notes: "olá" } }],
  prefs: { ...DEFAULT_PREFS, summaryHour: 20, estratega: false, tools: true, detect: false, playerName: "x", templates: [{ id: "t", name: "Full", army: { axe: 5 } }] },
  tabs: [{ worldId: "b", origin: "https://pt.tribalwars2.com/", game: "https://pt.tribalwars2.com/game.php?world=pt99&character_id=1", name: "Mundo" }]
};

describe("dados guardados", () => {
  it("não perde nem altera nada do que a 0.8 guardou", () => {
    const root = loadRoot(storage({ [STORAGE_KEY]: JSON.stringify(old) }));
    expect(root).toEqual(old);
    expect(loadRoot(storage({ [STORAGE_KEY]: JSON.stringify(root) }))).toEqual(old);
    expect(parseBackup(JSON.stringify(root))).toEqual(old);
  });
  it("guarda uma cópia quando os dados estão corrompidos", () => {
    const st = storage({ [STORAGE_KEY]: "{oops" });
    expect(loadRoot(st)).toMatchObject({ prefs: DEFAULT_PREFS, tabs: [] });
    expect(st.data[`${STORAGE_KEY}.corrompido`]).toBe("{oops");
  });
  it("migra a v0.4 para um mundo, com as preferências antigas", () => {
    const state = { version: 1, villages: [], notes: "n", settings: { worldSpeed: 2, alarmLead: 7, openGameOnStart: false } };
    for (const root of [loadRoot(storage({ [V04_KEY]: JSON.stringify(state) })), parseBackup(JSON.stringify(state))]) {
      expect(root.worlds).toMatchObject([{ state }]);
      expect(root.prefs).toMatchObject({ alarmLead: 7, openGameOnStart: false, estratega: true });
    }
  });
  it("corrige o que não faz sentido", () => {
    const root = sanitizeRoot({ worlds: [{ id: "a" }, { id: "a" }, null, 3], active: "z", tabs: [{ worldId: "z", origin: "javascript:1", game: "https://evil.pt/game.php?world=a&character_id=1", name: "x" }, "y"], prefs: { summaryHour: 99, resume: "sim" } });
    expect(new Set(root.worlds.map(w => w.id)).size).toBe(2);
    expect(root).toMatchObject({ active: "a", tabs: [{ worldId: "a", origin: "https://www.tribalwars2.com/" }], prefs: { summaryHour: 22, resume: true } });
    expect(root.tabs[0].game).toBeUndefined();
    for (const bad of [null, 3, [], {}]) expect(sanitizeRoot(bad).worlds).toHaveLength(1);
  });
  it("recusa ficheiros que não são cópias", () => {
    expect(parseBackup(JSON.stringify(emptyRoot())).worlds).toHaveLength(1);
    for (const bad of ["{}", "nada", "[]", "{\"version\":2}"]) expect(() => parseBackup(bad)).toThrow();
  });
  it("guarda só o servidor do jogo e recusa outros endereços", () => {
    expect(gameLink("https://pt.tribalwars2.com/game.php?token=abc&world=pt99&character_id=12#x")).toBe("https://pt.tribalwars2.com/game.php?world=pt99&character_id=12");
    for (const bad of ["https://pt.tribalwars2.com/", "https://tribalwars2.com.evil.pt/game.php?world=pt99&character_id=1", "https://pt.tribalwars2.com/game.php?world=<x>&character_id=1", null]) expect(gameLink(bad)).toBeUndefined();
    expect(gameOrigin("https://pt.tribalwars2.com/game.php?token=abc")).toBe("https://pt.tribalwars2.com/");
    for (const bad of ["https://tribalwars2.com.evil.pt/", "javascript:alert(1)", null]) expect(gameOrigin(bad)).toBe("https://www.tribalwars2.com/");
  });
  it("mantém as escolhas do Discord da 0.11 e junta os avisos novos", () => {
    const { prefs } = sanitizeRoot({ prefs: { discord: { attacks: "nobles", full: true, stopped: false, session: true, summary: false }, quiet: { on: true, from: 25, to: 7 } } });
    expect(prefs.discord).toMatchObject({ attacks: "nobles", full: true, stopped: false, summary: false, weekly: true, mention: false });
    expect(prefs).toMatchObject({ nobleAlarm: true, quiet: { on: true, from: 23, to: 7 }, pc: { idle: true, soon: false } });
  });
});
