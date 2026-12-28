// Quantas vezes por segundo o jogo desenha. Sem limite, desenha à velocidade do ecrã (180 num ecrã de 180 Hz), mesmo escondido.
// A página nunca passa a "escondida": nesse estado o jogo deixa de acertar o relógio, e os ataques saíam fora de horas.
import type { WebContents } from "electron";
import { worldKey } from "./estratega";

export const FOCUSED = 60, BACKGROUND = 30, HIDDEN = 1;

/** Corre na página do jogo: só atrasa o desenho, os relógios ficam como estavam. */
export function limitFrames(w: Window & { tw2Frames?: (perSecond: number) => void }, perSecond: number) {
  if (w.tw2Frames) { w.tw2Frames(perSecond); return; }
  const native = w.requestAnimationFrame.bind(w), cancel = w.cancelAnimationFrame.bind(w);
  let waiting = new Map<number, FrameRequestCallback>(), id = 1e9, step = 1000 / perSecond, next = 0, frame = 0, timer = 0;
  const run = (time: number) => {
    frame = 0;
    // A folga evita saltar uma imagem por décimas de milissegundo.
    if (time < next - 1) { plan(); return; }
    next = Math.max(next + step, time);
    const now = waiting;
    waiting = new Map();
    // Um erro numa animação não pode parar as outras.
    now.forEach(callback => { try { callback(time); } catch (error) { w.setTimeout(() => { throw error; }); } });
  };
  const plan = () => {
    if (frame || timer || !waiting.size) return;
    const wait = next - w.performance.now();
    if (wait > 100) timer = w.setTimeout(() => { timer = 0; frame = native(run); }, wait - 20);
    else frame = native(run);
  };
  w.requestAnimationFrame = callback => { waiting.set(++id, callback); plan(); return id; };
  w.cancelAnimationFrame = handle => { if (!waiting.delete(handle) && handle < 1e9) cancel(handle); };
  w.tw2Frames = value => {
    step = 1000 / value;
    // Ao voltar a abrir a janela desenha logo.
    next = 0;
    w.clearTimeout(timer); timer = 0;
    plan();
  };
}

type Shell = { isVisible: () => boolean; isMinimized: () => boolean; isFocused: () => boolean };

export function rateFor(shell: Shell | null, seen: boolean): number {
  if (!shell || !seen || !shell.isVisible() || shell.isMinimized()) return HIDDEN;
  return shell.isFocused() ? FOCUSED : BACKGROUND;
}

export function createFrames(shell: () => Shell | null) {
  const guests = new Map<number, { contents: WebContents; rate: number }>();
  let active: number | null = null;
  const apply = () => {
    for (const [id, guest] of guests) {
      // Enquanto não se sabe qual está à vista, contam todos.
      const rate = rateFor(shell(), active === null || active === id);
      if (guest.contents.isDestroyed() || guest.rate === rate) continue;
      guest.rate = rate;
      guest.contents.executeJavaScript(`(${limitFrames.toString()})(window, ${rate});0`).catch(() => { guest.rate = 0; });
    }
  };
  return {
    apply,
    watch(contents: WebContents) {
      const id = contents.id;
      contents.on("did-navigate", () => guests.delete(id));
      contents.once("destroyed", () => { guests.delete(id); if (active === id) active = null; });
      contents.on("dom-ready", () => { if (worldKey(contents.getURL())) { guests.set(id, { contents, rate: 0 }); apply(); } });
    },
    setActive(id: number) { active = id; apply(); }
  };
}
