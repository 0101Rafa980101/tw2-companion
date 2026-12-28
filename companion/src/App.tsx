import { useCallback, useEffect, useRef, useState } from "react";
import { Bell, ChevronLeft, CircleAlert, Crown, Download, Minus, Plus, RotateCw, Settings, Smartphone, Swords, Volume2, VolumeX, X } from "lucide-react";
import { GameView } from "./GameView";
import { Countdown, NoticesPanel } from "./Notices";
import { PhonePanel } from "./Phone";
import { SettingsPanel } from "./Settings";
import { ring } from "./lib/alarm";
import { keepGame } from "./lib/entry";
import { GAME_URL, gameOrigin, uid } from "./lib/store";
import type { SavedTab } from "./lib/store";
import { useRoot } from "./useRoot";

type Tab = SavedTab & { id: string };

const DRAWERS = { settings: "Definições", notices: "Avisos", phone: "Telemóvel" };

export default function App() {
  const [root, setRoot] = useRoot();
  const { prefs } = root;
  const [drawer, setDrawer] = useState<"settings" | "notices" | "phone" | null>(null);
  const [notices, setNotices] = useState<Notices>({ list: [], unread: 0 });
  const [worlds, setWorlds] = useState<WorldStatus[]>([]);
  const [alarm, setAlarm] = useState<GameAlarm | null>(null);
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
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setDrawer(null); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    void window.tw2?.notices().then(n => { if (n) setNotices(n); });
    void window.tw2?.status().then(setWorlds);
    const off = [window.tw2?.onNotices(setNotices), window.tw2?.onStatus(setWorlds), window.tw2?.onAlarm(setAlarm)];
    return () => off.forEach(f => f?.());
  }, []);
  // Um segundo nobre recomeça o alarme; «Já vi» cala-o.
  useEffect(() => (alarm ? ring() : undefined), [alarm]);
  // Com a central aberta, o que chega já está a ser visto.
  useEffect(() => { if (drawer === "notices" && notices.unread) window.tw2?.readNotices(); }, [drawer, notices.unread]);
  const toggle = (name: "settings" | "notices" | "phone") => setDrawer(d => (d === name ? null : name));
  const stopAll = () => { void window.tw2?.stopAll().then(() => showToast("Está tudo parado")); };
  const attacks = worlds.reduce((sum, w) => sum + w.attacks, 0), nobles = worlds.some(w => w.nobles > 0);
  const first = Math.min(...worlds.filter(w => w.attacks).map(w => w.arrive)), working = worlds.reduce((sum, w) => sum + w.running.length, 0);
  const statusOf = (name?: string) => worlds.find(w => w.world === name);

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
  const { resume, summary, summaryHour, autostart, discord, pc, quiet, nobleAlarm } = prefs;
  useEffect(() => { window.tw2?.setOptions({ resume, summary, summaryHour, autostart, discord, pc, quiet, nobleAlarm }); }, [resume, summary, summaryHour, autostart, discord, pc, quiet, nobleAlarm]);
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
      <img className="brand" src="./icon.png" alt="" width={24} height={24}/>
      <div className="tabs" role="tablist">{tabs.map(t => {
        const name = t.name ?? "Tribal Wars 2", s = statusOf(t.name);
        return <div key={t.id} className={`tab ${t.id === activeTab ? "active" : ""}`}>
          <button role="tab" aria-selected={t.id === activeTab} className="tab-name" title={name} onClick={() => activate(t)}>{s && <i className={`dot ${s.offline ? "grey" : s.attacks ? "red" : s.running.length ? "green" : "grey"}`}/>}<span>{name}</span></button>
          <button className="tab-close" title="Fechar separador" aria-label={`Fechar ${name}`} onClick={() => closeTab(t.id)}><X size={13}/></button>
        </div>;
      })}<button className="icon" title="Novo separador" aria-label="Novo separador" onClick={newTab}><Plus size={16}/></button></div>
      <div className="title-tools">
        {!update && progress && <span className="progress" title="Podes continuar a jogar">A descarregar {progress.version}<progress max={100} value={progress.percent}/></span>}
        {update && <button className="small primary update" title="Fecha a app, instala e volta a abrir" onClick={installUpdate}><Download size={14}/> Atualizar para {update}</button>}
        {attacks > 0 ? <button className={`chip ${nobles ? "red" : "amber"}`} title="Ver o que está a acontecer" onClick={() => toggle("notices")}>{nobles ? <Crown size={14}/> : <Swords size={14}/>}{attacks} {attacks === 1 ? "ataque" : "ataques"} · <Countdown to={first}/></button>
          : working > 0 && <button className="chip" title="Ver o que está ligado" onClick={() => toggle("notices")}><i className="dot green"/>{working} a trabalhar</button>}
        <button className="icon" title="Voltar atrás" aria-label="Voltar atrás" disabled={!activeTab} onClick={() => page()?.goBack()}><ChevronLeft size={16}/></button>
        <button className="icon" title="Recarregar o jogo" aria-label="Recarregar o jogo" disabled={!activeTab} onClick={() => page()?.reload()}><RotateCw size={14}/></button>
        <button className="icon" title="Diminuir zoom" aria-label="Diminuir zoom" onClick={() => setZoom(z => Math.max(0.5, +(z - 0.1).toFixed(1)))}><Minus size={14}/></button>
        <button className="zoom" title="Repor zoom" onClick={() => setZoom(1)}>{Math.round(zoom * 100)}%</button>
        <button className="icon" title="Aumentar zoom" aria-label="Aumentar zoom" onClick={() => setZoom(z => Math.min(2, +(z + 0.1).toFixed(1)))}><Plus size={14}/></button>
        <button className="icon" title={muted ? "Ligar som do jogo" : "Silenciar o jogo"} aria-label={muted ? "Ligar som do jogo" : "Silenciar o jogo"} onClick={() => setMuted(!muted)}>{muted ? <VolumeX size={16}/> : <Volume2 size={16}/>}</button>
        <i className="divider"/>
        <button className={`icon ${drawer === "phone" ? "on" : ""}`} title="Ver no telemóvel" aria-label="Ver no telemóvel" onClick={() => toggle("phone")}><Smartphone size={16}/></button>
        <button className={`icon bell ${drawer === "notices" ? "on" : ""}`} title="Avisos" aria-label={notices.unread ? `Avisos, ${notices.unread} por ler` : "Avisos"} onClick={() => toggle("notices")}><Bell size={16}/>{notices.unread > 0 && <b>{notices.unread > 99 ? "99+" : notices.unread}</b>}</button>
        <button className={`icon ${drawer === "settings" ? "on" : ""}`} title="Definições" aria-label="Definições" onClick={() => toggle("settings")}><Settings size={16}/></button>
      </div>
    </div>
    <main className="stage">
      {tabs.map(t => <GameView key={t.id} id={t.id} origin={t.game ?? t.origin} active={t.id === activeTab} muted={muted} zoom={zoom} onNavigate={onNavigate} register={register}/>)}
      {!tabs.length && <div className="no-game"><img src="./icon.png" alt="" width={92} height={92}/><b>Nenhum mundo aberto</b><span>Abre o jogo e entra no teu mundo. Da próxima vez, volta direto a ele.</span><button className="primary big" onClick={newTab}>Abrir Tribal Wars 2</button></div>}
      {drawer && <aside className="drawer" key={drawer} aria-label={DRAWERS[drawer]}>
        <header><h2>{DRAWERS[drawer]}</h2><button className="icon" title="Fechar (Esc)" aria-label="Fechar" onClick={() => setDrawer(null)}><X size={18}/></button></header>
        {drawer === "settings" ? <SettingsPanel root={root} setRoot={setRoot} toast={showToast} onTestAlarm={() => setAlarm({ world: "Teste", title: "É assim que o alarme toca", body: "Repete-se até carregares em «Já vi»." })}/>
          : drawer === "phone" ? <div className="drawer-body"><PhonePanel toast={showToast}/></div>
          : <div className="drawer-body"><NoticesPanel notices={notices.list} worlds={worlds} onStop={stopAll}/></div>}
      </aside>}
      {alarm && <div className="alarm" role="alertdialog" aria-label="Alarme de nobres"><span className="alarm-icon"><Crown size={30}/></span><div><b>{alarm.title}</b><small>{alarm.world}</small><p>{alarm.body}</p></div><button className="big" autoFocus onClick={() => setAlarm(null)}>Já vi</button></div>}
      {toast && <div className="toast" role="status" key={toast.id}><CircleAlert size={16}/><span>{toast.text}</span></div>}
    </main>
  </>;
}
