import { describe, expect, it } from "vitest";
import { limitFrames, rateFor } from "../electron/frames";

/** Janela com um ecrã de 180 Hz e relógio simulado. */
function fake() {
  let now = 0, id = 0;
  const frames = new Map<number, FrameRequestCallback>(), timers = new Map<number, { at: number; run: () => void }>();
  const w = {
    performance: { now: () => now },
    requestAnimationFrame: (f: FrameRequestCallback) => { frames.set(++id, f); return id; },
    cancelAnimationFrame: (i: number) => { frames.delete(i); },
    setTimeout: (run: () => void, ms = 0) => { timers.set(++id, { at: now + ms, run }); return id; },
    clearTimeout: (i: number) => { timers.delete(i); }
  };
  const errors: unknown[] = [];
  let awake = 0;
  const advance = (ms: number) => {
    for (const end = now + ms; now < end;) {
      now += 1000 / 180;
      for (const [i, t] of [...timers]) if (t.at <= now) { timers.delete(i); try { t.run(); } catch (e) { errors.push(e); } }
      const list = [...frames.values()]; frames.clear(); awake += list.length; list.forEach(f => f(now));
    }
  };
  return { w: w as unknown as Window & { tw2Frames?: (n: number) => void }, advance, errors, awake: () => awake };
}
const loop = (w: Window) => { let n = 0; const draw = () => { n++; w.requestAnimationFrame(draw); }; w.requestAnimationFrame(draw); return () => { const v = n; n = 0; return v; }; };

describe("Desenho do jogo", () => {
  it("limita as imagens e volta logo quando a janela abre", () => {
    const f = fake(); limitFrames(f.w, 60);
    const count = loop(f.w);
    f.advance(2000); const fast = count(); expect(fast).toBeGreaterThanOrEqual(115); expect(fast).toBeLessThanOrEqual(122);
    limitFrames(f.w, 1); f.advance(200); count(); const before = f.awake();
    f.advance(5000); expect(count()).toBeLessThanOrEqual(6); expect(f.awake() - before).toBeLessThan(40);
    limitFrames(f.w, 60); f.advance(50); expect(count()).toBeGreaterThanOrEqual(2);
  });
  it("respeita os cancelamentos e um erro não pára o resto", () => {
    const f = fake(); limitFrames(f.w, 60);
    let ran = "";
    const id = f.w.requestAnimationFrame(() => { ran += "a"; });
    f.w.requestAnimationFrame(() => { throw new Error("x"); });
    f.w.requestAnimationFrame(() => { ran += "b"; });
    f.w.cancelAnimationFrame(id); f.advance(100);
    expect(ran).toBe("b"); expect(f.errors).toHaveLength(1);
  });
  it("escolhe pelo que está à vista", () => {
    const shell = (visible: boolean, minimized: boolean, focused: boolean) => ({ isVisible: () => visible, isMinimized: () => minimized, isFocused: () => focused });
    expect([rateFor(shell(true, false, true), true), rateFor(shell(true, false, false), true), rateFor(shell(false, false, false), true), rateFor(shell(true, true, false), true), rateFor(shell(true, false, true), false), rateFor(null, true)]).toEqual([60, 30, 1, 1, 1, 1]);
  });
});
