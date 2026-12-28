// Vigia o separador do jogo: volta a abri-lo quando bloqueia ou perde a ligação, e diz-te quando já só tu podes resolver.
import type { WebContents } from "electron";
import { worldKey } from "./estratega";

export const TICK = 30_000;
/** Bloqueado: três perguntas seguidas sem resposta. Conta voltas e não horas, para não confundir com o PC a dormir. */
const FROZEN_TICKS = 3;
/** O próprio jogo tenta religar-se; só depois disto é que se recarrega. */
const OFFLINE_SECONDS = 180;
const MAX_RELOADS = 3;
const WINDOW = 60 * 60_000;

export type Trouble = "stuck" | "kicked";
type Config = {
  online: () => boolean; now?: () => number; wait?: (ms: number) => Promise<void>;
  /** Voltou a abrir sozinho. */
  onRecover: (id: number, why: "crash" | "frozen" | "offline") => void;
  onTrouble: (id: number, trouble: Trouble) => void;
};

export function createGuard(c: Config) {
  const now = c.now ?? Date.now, wait = c.wait ?? (ms => new Promise<void>(r => setTimeout(r, ms)));
  type Guest = { contents: WebContents; world: string | null; silent: number; asking: boolean; reloads: number[]; told: Set<Trouble>; recovering: number; failed: boolean };
  const guests = new Map<number, Guest>();

  function tell(id: number, g: Guest, trouble: Trouble) {
    if (g.told.has(trouble)) return;
    g.told.add(trouble);
    c.onTrouble(id, trouble);
  }
  function reload(id: number, g: Guest, why: "crash" | "frozen" | "offline") {
    g.reloads = g.reloads.filter(t => t > now() - WINDOW);
    // Se não resolveu à terceira, insistir só fazia pedidos ao jogo sem parar.
    if (g.reloads.length >= MAX_RELOADS) { tell(id, g, "stuck"); return; }
    g.reloads.push(now());
    g.recovering = now();
    g.silent = 0; g.asking = false;
    g.contents.reload();
    c.onRecover(id, why);
  }

  return {
    watch(contents: WebContents) {
      const id = contents.id;
      const g: Guest = { contents, world: null, silent: 0, asking: false, reloads: [], told: new Set(), recovering: -Infinity, failed: false };
      guests.set(id, g);
      contents.once("destroyed", () => guests.delete(id));
      contents.on("did-navigate", (_e, url) => { g.world = worldKey(url); g.silent = 0; g.asking = false; g.failed = false; g.told.clear(); });
      // Sem internet ao abrir, por exemplo com o Windows a arrancar: tenta outra vez quando houver ligação. -3 é uma navegação cancelada.
      contents.on("did-fail-load", (_e, code, _text, url, main) => {
        if (!main || code === -3 || !worldKey(url)) return;
        g.world = worldKey(url); g.failed = true;
      });
      contents.on("render-process-gone", (_e, details) => {
        // Só o jogo: na página inicial não há nada a trabalhar.
        if (!g.world || details.reason === "clean-exit") return;
        const why = g.silent >= FROZEN_TICKS ? "frozen" : "crash";
        void wait(3000).then(() => { if (guests.get(id) === g && !contents.isDestroyed()) reload(id, g, why); });
      });
    },
    tick() {
      for (const [id, g] of guests) {
        if (!g.world || g.contents.isDestroyed()) continue;
        if (g.failed) { if (c.online()) reload(id, g, "offline"); continue; }
        if (!g.asking) {
          g.asking = true; g.silent = 0;
          g.contents.executeJavaScript("0").catch(() => undefined).finally(() => { g.asking = false; g.silent = 0; });
          continue;
        }
        // Fechar o processo à força dispara o «render-process-gone», que volta a abrir.
        if (++g.silent === FROZEN_TICKS) g.contents.forcefullyCrashRenderer();
      }
    },
    /** Estado da ligação, dito pela Estratega TW2. */
    connection(id: number, offline: number, kicked: boolean) {
      const g = guests.get(id);
      if (!g) return;
      if (!offline) { g.told.clear(); return; }
      if (!c.online()) return;
      // O servidor fechou a ligação: pode estar aberto no telemóvel, e recarregar tirava-o de lá.
      if (kicked) { if (offline >= 20) tell(id, g, "kicked"); return; }
      // Espera que o recarregar anterior acabe antes de contar outro.
      if (offline >= OFFLINE_SECONDS && now() - g.recovering > OFFLINE_SECONDS * 1000) reload(id, g, "offline");
    },
    /** O recarregar é daqui e não do jogador. */
    reloading: (id: number) => now() - (guests.get(id)?.recovering ?? -Infinity) < 10_000,
    /** Acabou de ser recarregado por aqui, por isso cair na página inicial não foi escolha do jogador. */
    recovering: (id: number) => now() - (guests.get(id)?.recovering ?? -Infinity) < 120_000
  };
}
