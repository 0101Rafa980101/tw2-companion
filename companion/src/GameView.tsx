import { memo, useEffect, useRef, useState } from "react";
import { RotateCw } from "lucide-react";
import { entryScript, isLanding } from "./lib/entry";
import { GAME_URL, gameLink } from "./lib/store";

type Props = {
  id: string; origin: string; active: boolean; muted: boolean; zoom: number;
  onNavigate: (id: string, url: string) => void; register: (id: string, view: GameWebview | null) => void;
};

/** Um separador do jogo. Fica sempre montado, para mudar de separador nunca recarregar o jogo. */
export const GameView = memo(function GameView({ id, origin, active, muted, zoom, onNavigate, register }: Props) {
  const ref = useRef<GameWebview>(null);
  // O endereço inicial fica fixo: mudar o atributo src recarregava o jogo.
  const [src] = useState(origin);
  // Só na primeira página: se fores à página inicial de propósito, ficas lá.
  const entry = useRef(true);
  // O último mundo aberto neste separador, para voltar a ele se a sessão cair.
  const world = useRef(gameLink(src));
  const returns = useRef<number[]>([]);
  const [ready, setReady] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const view = ref.current;
    if (!view) return;
    const handlers: Record<string, (e: Event) => void> = {
      // Antes disto os métodos do webview lançam erro, por isso só agora fica disponível.
      "dom-ready": () => {
        setReady(true); register(id, view);
        const first = entry.current, saved = world.current;
        entry.current = false;
        if (!isLanding(view.getURL())) return;
        world.current = undefined;
        if (!first && !saved) return;
        void (async () => {
          const guest = view.getWebContentsId(), alone = saved && await window.tw2?.unattended(guest);
          if (!first && !alone) return;
          if (alone) {
            // Entrar e voltar a cair sem parar não resolve nada: à quarta vez numa hora, avisa.
            returns.current = [...returns.current.filter(t => t > Date.now() - 3_600_000), Date.now()];
            if (returns.current.length > 3) { window.tw2?.sessionLost(guest); return; }
          }
          const result: unknown = await view.executeJavaScript(entryScript(saved));
          // «none»: a sessão está bem, o mundo é que já não está na lista.
          if (alone && (result === "empty" || result === "timeout")) window.tw2?.sessionLost(guest);
        })().catch(() => undefined);
      },
      "did-start-loading": () => { setLoading(true); setError(""); },
      "did-stop-loading": () => setLoading(false),
      "did-navigate": e => { const { url } = e as Event & { url: string }; world.current = gameLink(url) ?? world.current; onNavigate(id, url); },
      "did-fail-load": e => {
        const { errorCode, errorDescription, isMainFrame } = e as Event & { errorCode: number; errorDescription: string; isMainFrame: boolean };
        // -3 é uma navegação cancelada (redirecionamentos do próprio site), não uma falha.
        if (isMainFrame && errorCode !== -3) setError(errorDescription || `Erro ${errorCode}`);
      },
      "render-process-gone": () => setError("O separador do jogo deixou de responder")
    };
    for (const [name, fn] of Object.entries(handlers)) view.addEventListener(name, fn);
    return () => {
      for (const [name, fn] of Object.entries(handlers)) view.removeEventListener(name, fn);
      register(id, null);
    };
  }, [id, src, onNavigate, register]);

  useEffect(() => { if (ready) ref.current?.setAudioMuted(muted); }, [ready, muted]);
  useEffect(() => { if (ready) ref.current?.setZoomFactor(zoom); }, [ready, zoom, loading]);

  // O jogo que não está à vista desenha menos, para não pesar.
  useEffect(() => { if (ready && active && ref.current) window.tw2?.setActiveView(ref.current.getWebContentsId()); }, [ready, active]);

  return <div className={`game ${active ? "" : "hidden"}`}>
    {loading && <div className="loadbar"/>}
    {!ready && !error && <div className="splash" role="status"><img src="./icon.png" alt="" width={104} height={104}/><b>TW2 Companion</b><span>A abrir o jogo…</span></div>}
    <webview ref={ref} src={src} partition="persist:tw2"/>
    {error && <div className="game-error"><b>Não foi possível abrir o jogo</b><span>{error}</span>
      <button className="primary" onClick={() => { setError(""); void ref.current?.loadURL(GAME_URL).catch(() => undefined); }}><RotateCw size={15}/> Tentar de novo</button></div>}
  </div>;
});
