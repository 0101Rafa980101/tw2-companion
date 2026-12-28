import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, Minus, Plus, RotateCw, Settings, Volume2, VolumeX, X } from "lucide-react";
import { GameView } from "./GameView";
import { SettingsPanel } from "./Settings";
import { keepGame } from "./lib/entry";
import { GAME_URL, gameOrigin, uid } from "./lib/store";
import type { SavedTab } from "./lib/store";
import { useRoot } from "./useRoot";

type Tab = SavedTab & { id: string };

export default function App() {
  const [root, setRoot] = useRoot();
  const { prefs } = root;
  const [settings, setSettings] = useState(false);
  const [toast, setToast] = useState<{ id: number; text: string } | null>(null);
  const newTabOf = (worldId: string): Tab => ({ id: uid(), worldId, origin: GAME_URL });
  const [tabs, setTabs] = useState<Tab[]>(() => {
    if (!prefs.openGameOnStart) return [];
    const saved = root.tabs.map(t => ({ id: uid(), ...t }));
    return saved.length ? saved : [newTabOf(root.active)];
  });
  const [activeTab, setActiveTab] = useState(() => (tabs.find(t => t.worldId === root.active) ?? tabs[0])?.id ?? "");
  const [muted, setMuted] = useState(false);
  const [zoom, setZoom] = useState(1);
  const views = useRef(new Map<string, GameWebview>());

  const showToast = useCallback((text: string) => setToast({ id: Date.now() + Math.random(), text }), []);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4500);
    return () => clearTimeout(t);
  }, [toast]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setSettings(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const [update, setUpdate] = useState<string | null>(null);
  const [progress, setProgress] = useState<{ version: string; percent: number } | null>(null);
  useEffect(() => window.tw2?.onUpdateProgress(setProgress), []);
  useEffect(() => {
    void window.tw2?.checkUpdate().then(r => { if (r?.version) setUpdate(r.version); });
    return window.tw2?.onUpdate(setUpdate);
  }, []);
  const installUpdate = () => { void window.tw2?.installUpdate().then(ok => { if (!ok) { setUpdate(null); showToast("Não consegui instalar a atualização"); } }); };
  useEffect(() => { window.tw2?.setCloseToTray(prefs.closeToTray); }, [prefs.closeToTray]);
  useEffect(() => { window.tw2?.setEstratega(prefs.estratega); }, [prefs.estratega]);
  const { resume, summary, summaryHour, autostart, discord } = prefs;
  useEffect(() => { window.tw2?.setOptions({ resume, summary, summaryHour, autostart, discord }); }, [resume, summary, summaryHour, autostart, discord]);
  useEffect(() => window.tw2?.onWorld(({ id, name }) => {
    const tab = [...views.current].find(([, view]) => view.getWebContentsId() === id)?.[0];
    if (tab) setTabs(t => t.map(x => (x.id === tab ? { ...x, name } : x)));
  }), []);

  // Guarda os separadores para os reabrir na próxima vez.
  useEffect(() => {
    if (!prefs.openGameOnStart) return;
    const saved = tabs.map(({ worldId, origin, game, name }) => ({ worldId, origin, ...(game ? { game, ...(name ? { name } : {}) } : {}) }));
    setRoot(r => (JSON.stringify(r.tabs) === JSON.stringify(saved) ? r : { ...r, tabs: saved }));
  }, [tabs, prefs.openGameOnStart, setRoot]);

  const register = useCallback((id: string, page: GameWebview | null) => { if (page) views.current.set(id, page); else views.current.delete(id); }, []);
  const onNavigate = useCallback((id: string, url: string) => {
    const origin = gameOrigin(url);
    setTabs(t => t.map(x => {
      if (x.id !== id) return x;
      const game = keepGame(x.game, url);
      return x.origin === origin && x.game === game ? x : { ...x, origin, game, name: game && game === x.game ? x.name : undefined };
    }));
  }, []);
  const activate = (t: Tab) => { setActiveTab(t.id); setRoot(r => (r.active === t.worldId || !r.worlds.some(w => w.id === t.worldId) ? r : { ...r, active: t.worldId })); };
  const newTab = () => { const t = newTabOf(root.active); setTabs(v => [...v, t]); setActiveTab(t.id); };
  const closeTab = (id: string) => {
    const index = tabs.findIndex(t => t.id === id);
    const rest = tabs.filter(t => t.id !== id);
    setTabs(rest);
    if (activeTab !== id) return;
    const next = rest[Math.min(index, rest.length - 1)];
    if (next) activate(next); else setActiveTab("");
  };
  const page = () => views.current.get(activeTab);

  return <>
    <div className="titlebar">
      <div className="tabs" role="tablist">{tabs.map(t => {
        const name = t.name ?? "Tribal Wars 2";
        return <div key={t.id} className={`tab ${t.id === activeTab ? "active" : ""}`}>
          <button role="tab" aria-selected={t.id === activeTab} className="tab-name" title={name} onClick={() => activate(t)}><span>{name}</span></button>
          <button className="tab-close" title="Fechar separador" aria-label={`Fechar ${name}`} onClick={() => closeTab(t.id)}><X size={13}/></button>
        </div>;
      })}<button className="icon" title="Novo separador" aria-label="Novo separador" onClick={newTab}><Plus size={16}/></button></div>
      <div className="title-tools">
        {!update && progress && <span className="progress" title="Podes continuar a jogar">A descarregar {progress.version}: {progress.percent}%</span>}
        {update && <button className="small primary update" title="Fecha a app, instala e volta a abrir" onClick={installUpdate}>Atualizar para {update}</button>}
        <button className="icon" title="Voltar atrás" aria-label="Voltar atrás" disabled={!activeTab} onClick={() => page()?.goBack()}><ChevronLeft size={16}/></button>
        <button className="icon" title="Recarregar o jogo" aria-label="Recarregar o jogo" disabled={!activeTab} onClick={() => page()?.reload()}><RotateCw size={14}/></button>
        <button className="icon" title="Diminuir zoom" aria-label="Diminuir zoom" onClick={() => setZoom(z => Math.max(0.5, +(z - 0.1).toFixed(1)))}><Minus size={14}/></button>
        <button className="zoom" title="Repor zoom" onClick={() => setZoom(1)}>{Math.round(zoom * 100)}%</button>
        <button className="icon" title="Aumentar zoom" aria-label="Aumentar zoom" onClick={() => setZoom(z => Math.min(2, +(z + 0.1).toFixed(1)))}><Plus size={14}/></button>
        <button className="icon" title={muted ? "Ligar som do jogo" : "Silenciar o jogo"} aria-label={muted ? "Ligar som do jogo" : "Silenciar o jogo"} onClick={() => setMuted(!muted)}>{muted ? <VolumeX size={16}/> : <Volume2 size={16}/>}</button>
        <button className={`icon ${settings ? "on" : ""}`} title="Definições" aria-label="Definições" onClick={() => setSettings(!settings)}><Settings size={16}/></button>
      </div>
    </div>
    <main className="stage">
      {tabs.map(t => <GameView key={t.id} id={t.id} origin={t.game ?? t.origin} active={t.id === activeTab} muted={muted} zoom={zoom} onNavigate={onNavigate} register={register}/>)}
      {!tabs.length && <div className="no-game"><b>Nenhum mundo aberto</b><button className="primary" onClick={newTab}>Abrir Tribal Wars 2</button></div>}
      {settings && <aside className="drawer" aria-label="Definições">
        <header><h2>Definições</h2><button className="icon" title="Fechar (Esc)" aria-label="Fechar definições" onClick={() => setSettings(false)}><X size={18}/></button></header>
        <div className="drawer-body"><SettingsPanel root={root} setRoot={setRoot} toast={showToast}/></div>
      </aside>}
      {toast && <div className="toast" role="status" key={toast.id}><span>{toast.text}</span></div>}
    </main>
  </>;
}
