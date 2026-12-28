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
        if (!entry.current) return;
        entry.current = false;
        if (isLanding(view.getURL())) view.executeJavaScript(entryScript(gameLink(src))).catch(() => undefined);
      },
      "did-start-loading": () => { setLoading(true); setError(""); },
      "did-stop-loading": () => setLoading(false),
      "did-navigate": e => onNavigate(id, (e as Event & { url: string }).url),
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
    <webview ref={ref} src={src} partition="persist:tw2"/>
    {error && <div className="game-error"><b>Não foi possível abrir o jogo</b><span>{error}</span>
      <button className="primary" onClick={() => { setError(""); void ref.current?.loadURL(GAME_URL).catch(() => undefined); }}><RotateCw size={15}/> Tentar de novo</button></div>}
  </div>;
});
