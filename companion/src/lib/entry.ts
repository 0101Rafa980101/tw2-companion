import { gameLink } from "./store";

/** Página inicial do servidor, onde se escolhe o mundo. */
export function isLanding(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === "https:" && u.hostname.endsWith(".tribalwars2.com") && u.hostname !== "www.tribalwars2.com" && (u.pathname === "/" || u.pathname === "/page");
  } catch {
    return false;
  }
}

/**
 * Entra no mundo guardado a partir da página inicial, com a função do próprio site.
 * Só funciona com a sessão já iniciada: nunca lê nem escreve nome, palavra-passe ou token.
 * Sem mundo guardado, só entra se a conta tiver um único mundo.
 */
export function entryScript(game: string | undefined, tries = 40): string {
  const link = gameLink(game), q = link ? new URL(link).searchParams : null;
  const want = q ? { world: q.get("world"), character: q.get("character_id") } : null;
  return `(async () => {
    const want = ${JSON.stringify(want)};
    for (let i = 0; i < ${tries}; i++) {
      for (const e of window.angular ? document.querySelectorAll(".ng-scope") : []) {
        const s = window.angular.element(e).scope();
        if (!s || !Array.isArray(s.playerWorlds) || typeof s.openWorld !== "function" || !s.showPlayBtn) continue;
        const mine = s.playerWorlds.filter(w => w && !w.loginDisabled);
        const world = want ? mine.find(w => w.id === want.world && String(w.charId) === want.character) : s.playerWorlds.length === 1 ? mine[0] : null;
        if (!world) return s.playerWorlds.length ? "none" : "empty";
        s.openWorld(world);
        return "entered";
      }
      await new Promise(r => setTimeout(r, 500));
    }
    return "timeout";
  })()`;
}

/** O que fica guardado no separador depois de mudar de página: a página inicial não apaga o último mundo. */
export function keepGame(previous: string | undefined, url: string): string | undefined {
  const next = gameLink(url);
  if (next || !previous) return next;
  try {
    return isLanding(url) && new URL(url).origin === new URL(previous).origin ? previous : undefined;
  } catch {
    return undefined;
  }
}
