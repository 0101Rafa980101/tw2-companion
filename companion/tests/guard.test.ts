import { EventEmitter } from "node:events";
import type { WebContents } from "electron";
import { describe, expect, it, vi } from "vitest";
import { createGuard } from "../electron/guard";

const WORLD = "https://pt.tribalwars2.com/game.php?world=pt99&character_id=1", HOME = "https://pt.tribalwars2.com/";
const flush = () => new Promise(r => setTimeout(r, 5));
function setup(url = WORLD) {
  const s = { online: true, now: 0, frozen: false };
  const c = Object.assign(new EventEmitter(), {
    id: 7, reload: vi.fn(), isDestroyed: () => false,
    executeJavaScript: vi.fn(() => (s.frozen ? new Promise(() => undefined) : Promise.resolve(0))),
    forcefullyCrashRenderer: vi.fn(() => c.emit("render-process-gone", {}, { reason: "killed" }))
  });
  const onRecover = vi.fn(), onTrouble = vi.fn();
  const g = createGuard({ online: () => s.online, now: () => s.now, wait: () => Promise.resolve(), onRecover, onTrouble });
  g.watch(c as unknown as WebContents); if (url) c.emit("did-navigate", {}, url);
  return { s, c, g, onRecover, onTrouble, crash: async (reason = "crashed") => { c.emit("render-process-gone", {}, { reason }); await flush(); } };
}

describe("Vigia do jogo", () => {
  it("volta a abrir quando bloqueia, e à quarta vez numa hora avisa uma só vez", async () => {
    const t = setup();
    for (let i = 0; i < 6; i++) await t.crash();
    expect(t.c.reload).toHaveBeenCalledTimes(3); expect(t.onTrouble.mock.calls).toEqual([[7, "stuck"]]);
    expect(t.g.recovering(7)).toBe(true); t.s.now += 3_600_001; expect(t.g.recovering(7)).toBe(false);
    await t.crash(); expect(t.c.reload).toHaveBeenCalledTimes(4);
  });
  it("fechar normalmente ou a página inicial não conta", async () => {
    const a = setup(); await a.crash("clean-exit"); expect(a.c.reload).not.toHaveBeenCalled();
    const b = setup(HOME); await b.crash(); expect(b.c.reload).not.toHaveBeenCalled();
  });
  it("reconhece um separador que deixou de responder", async () => {
    const t = setup();
    for (let i = 0; i < 10; i++) { t.g.tick(); await flush(); }
    expect(t.c.forcefullyCrashRenderer).not.toHaveBeenCalled();
    t.s.frozen = true; for (let i = 0; i < 3; i++) { t.g.tick(); await flush(); }
    expect(t.c.forcefullyCrashRenderer).not.toHaveBeenCalled();
    t.g.tick(); await flush(); expect(t.onRecover.mock.calls).toEqual([[7, "frozen"]]); expect(t.c.reload).toHaveBeenCalledTimes(1);
  });
  it("sem ligação: espera pelo jogo, e não recarrega sem internet nem de seguida", () => {
    const t = setup();
    t.g.connection(7, 100, false); t.s.online = false; t.g.connection(7, 500, false); expect(t.c.reload).not.toHaveBeenCalled();
    t.s.online = true; for (let i = 0; i < 10; i++) t.g.connection(7, 500, false); expect(t.c.reload).toHaveBeenCalledTimes(1); expect(t.g.reloading(7)).toBe(true);
    t.s.now += 200_000; t.g.connection(7, 700, false); expect(t.c.reload).toHaveBeenCalledTimes(2);
  });
  it("se foi o servidor a fechar, não recarrega: avisa uma vez até voltar", () => {
    const t = setup(); for (let i = 0; i < 5; i++) t.g.connection(7, 600, true);
    expect(t.c.reload).not.toHaveBeenCalled(); expect(t.onTrouble.mock.calls).toEqual([[7, "kicked"]]);
    t.g.connection(7, 0, false); t.g.connection(7, 30, true); expect(t.onTrouble).toHaveBeenCalledTimes(2);
  });
  it("abriu sem internet: tenta quando houver", () => {
    const t = setup(""); t.c.emit("did-fail-load", {}, -106, "", WORLD, true); t.s.online = false; t.g.tick(); expect(t.c.reload).not.toHaveBeenCalled();
    t.s.online = true; t.g.tick(); expect(t.c.reload).toHaveBeenCalledTimes(1);
    t.c.emit("did-navigate", {}, WORLD); t.g.tick(); expect(t.c.reload).toHaveBeenCalledTimes(1);
  });
});
