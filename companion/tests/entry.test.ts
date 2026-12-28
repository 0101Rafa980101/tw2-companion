import { describe, expect, it, vi } from "vitest";
import { entryScript, isLanding, keepGame } from "../src/lib/entry";

const GAME = "https://pt.tribalwars2.com/game.php?world=pt1&character_id=7";
type W = { id: string; charId: number; loginDisabled?: boolean };
async function enter(game: string | undefined, worlds: W[], showPlayBtn = true) {
  const openWorld = vi.fn(), scope = { playerWorlds: worlds, openWorld, showPlayBtn };
  const window = { angular: { element: () => ({ scope: () => scope }) } }, document = { querySelectorAll: () => [{}] };
  const result = await new Function("window", "document", `return ${entryScript(game, 1)}`)(window, document) as string;
  return { result, opened: openWorld.mock.calls.map(c => (c[0] as W).id) };
}

describe("entrar no mundo", () => {
  it("entra no mundo guardado", async () => {
    expect(await enter(GAME, [{ id: "pt2", charId: 7 }, { id: "pt1", charId: 7 }])).toEqual({ result: "entered", opened: ["pt1"] });
  });
  it("não entra noutro mundo nem noutra personagem", async () => {
    expect((await enter(GAME, [{ id: "pt2", charId: 7 }, { id: "pt1", charId: 8 }])).opened).toEqual([]);
    expect((await enter(GAME, [{ id: "pt1", charId: 7, loginDisabled: true }])).opened).toEqual([]);
  });
  it("sem mundo guardado só entra se houver um", async () => {
    expect((await enter(undefined, [{ id: "pt1", charId: 7 }])).opened).toEqual(["pt1"]);
    expect((await enter(undefined, [{ id: "pt1", charId: 7 }, { id: "pt2", charId: 7 }])).opened).toEqual([]);
  });
  it("não faz nada sem sessão iniciada", async () => {
    expect(await enter(GAME, [], false)).toEqual({ result: "timeout", opened: [] });
  });
  it("um endereço estranho não chega à página", () => {
    expect(entryScript("https://x.pt/game.php?world=a\"b&character_id=1")).toContain("want = null");
  });
  it("reconhece a página inicial", () => {
    expect(["https://pt.tribalwars2.com/", "https://pt.tribalwars2.com/page#/"].every(isLanding)).toBe(true);
    expect([GAME, "https://www.tribalwars2.com/", "https://x.pt/", "http://pt.tribalwars2.com/"].some(isLanding)).toBe(false);
  });
  it("a página inicial não apaga o mundo guardado", () => {
    expect(keepGame(GAME, "https://pt.tribalwars2.com/page")).toBe(GAME);
    expect(keepGame(GAME, "https://br.tribalwars2.com/")).toBeUndefined();
    expect(keepGame(GAME, GAME.replace("pt1", "pt2"))).toContain("pt2");
  });
});
