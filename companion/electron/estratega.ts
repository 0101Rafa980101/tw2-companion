// Carrega a Estratega TW2 (a mesma da extensão do browser) na página de um mundo aberto na aplicação.
import type { WebContents } from "electron";

/** Identifica o mundo aberto, ou null se a página não for a de um mundo. */
export function worldKey(rawUrl: string): string | null {
  try {
    const { protocol, hostname, pathname, searchParams } = new URL(rawUrl);
    if (protocol !== "https:" || !hostname.endsWith(".tribalwars2.com") || pathname !== "/game.php") return null;
    return `${hostname}/${searchParams.get("world") ?? ""}/${searchParams.get("character_id") ?? ""}`;
  } catch {
    return null;
  }
}

type Options = { read: () => string; enabled: () => boolean; onDuplicate: () => void; onLoaded: (contents: WebContents, key: string) => void; onGone: (id: number) => void; onError: (error: unknown) => void };

/** Devolve a função que vigia um separador do jogo. */
export function createLoader({ read, enabled, onDuplicate, onLoaded, onGone, onError }: Options) {
  // Dois separadores no mesmo mundo dariam ordens a dobrar: só o primeiro fica com a Estratega TW2.
  const active = new Map<number, string>();
  return (contents: WebContents) => {
    const id = contents.id;
    const gone = () => { if (active.delete(id)) onGone(id); };
    contents.on("did-navigate", gone);
    contents.on("render-process-gone", gone);
    contents.once("destroyed", gone);
    contents.on("dom-ready", () => {
      const key = worldKey(contents.getURL());
      if (!key || !enabled() || active.has(id)) return;
      if ([...active.values()].includes(key)) { onDuplicate(); return; }
      active.set(id, key);
      Promise.resolve().then(read)
        // O resultado tem de ser um valor simples para voltar da página.
        .then(code => contents.executeJavaScript(`${code}\n;0`))
        .then(() => { if (active.get(id) === key) onLoaded(contents, key); })
        .catch((error: unknown) => { gone(); onError(error); });
    });
  };
}
