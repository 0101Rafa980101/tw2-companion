import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { ArrowLeft, ChevronLeft, History, LayoutGrid, Minus, PanelRight, PictureInPicture2, Plus, RotateCw, Settings, Volume2, VolumeX, X } from "lucide-react";
import { Ctx } from "./ctx";
import type { AppContext, CommandDraft, PanelId, View } from "./ctx";
import { GameView } from "./GameView";
import { QuickMode } from "./QuickMode";
import { SendMode } from "./SendMode";
import { copyText } from "./clipboard";
import { QUICK_MODES } from "./lib/quick";
import type { QuickMode as Mode } from "./lib/quick";
import { READ_SCRIPT, applyDetected, parseDetected } from "./lib/detect";
import { GAME_URL, LOG_LIMIT, MODULES, dueAlarms, gameLink, gameOrigin, isQuiet, newWorld, uid } from "./lib/store";
import type { ModuleId, Root, State, SavedTab } from "./lib/store";
import { duration } from "./lib/time";
import { MODULE_LABEL, moduleStatus } from "./status";
import { beep } from "./sound";
import { useNow, useRoot } from "./useRoot";
import { LogPanel, Overview, SettingsPanel, VillagesPanel } from "./modules/general";
import { BuilderPanel, FarmPanel, MarketPanel, RecruiterPanel } from "./modules/economy";
import { CommandsPanel, DefensePanel } from "./modules/military";
import { OperationsPanel } from "./modules/operations";
import { DiaryPanel, PlayersPanel } from "./modules/intel";
import { CalculatorPanel, MapPanel } from "./modules/tools";

const PANELS: Record<PanelId, { title: string; view: () => ReactNode; wide?: boolean }> = {
  overview: { title: "Visão geral", view: Overview }, farm: { title: "Farm", view: FarmPanel },
  builder: { title: "Construção", view: BuilderPanel }, recruiter: { title: "Recrutamento", view: RecruiterPanel },
  market: { title: "Mercado", view: MarketPanel }, defense: { title: "Defesa", view: DefensePanel },
  commands: { title: "Comandos", view: CommandsPanel }, operations: { title: "Operações", view: OperationsPanel },
  villages: { title: "Aldeias", view: VillagesPanel }, players: { title: "Jogadores", view: PlayersPanel }, diary: { title: "Diário", view: DiaryPanel },
  calculator: { title: "Calculadora", view: CalculatorPanel }, map: { title: "Mapa", view: MapPanel, wide: true },
  settings: { title: "Definições", view: SettingsPanel }, log: { title: "Histórico", view: LogPanel }
};
const EXTRA: PanelId[] = ["operations", "villages", "players", "diary", "calculator", "map"];
/** Ctrl+0 é a visão geral e Ctrl+1…9 segue a ordem da barra. */
const SHORTCUTS: PanelId[] = ["overview", ...MODULES, "operations", "villages", "map"];
type Tab = SavedTab & { id: string };
type Toast = { id: number; text: string; undo?: () => void };

const inWorld = (root: Root, worldId: string, fn: (s: State) => State): Root =>
  ({ ...root, worlds: root.worlds.map(w => (w.id === worldId ? { ...w, state: fn(w.state) } : w)) });
const withLog = (s: State, module: ModuleId, text: string): State =>
  ({ ...s, log: [{ id: uid(), at: Date.now(), module, text }, ...s.log].slice(0, LOG_LIMIT) });

export default function App({ view }: { view: View }) {
  const main = view === "main";
  const [root, setRoot] = useRoot(main);
  const now = useNow();
  const world = root.worlds.find(w => w.id === root.active) ?? root.worlds[0];
  const { state } = world;
  const { prefs } = root;
  /** Painéis de planeamento antigos: desligados, fica só o jogo com a Estratega TW2. As janelas à parte são sempre painéis. */
  const tools = !main || prefs.tools;
  const [panel, setPanel] = useState<PanelId | null>(() => (tools ? (main && state.villages.length ? null : "overview") : null));
  const [logFilter, setLogFilter] = useState<ModuleId | null>(null);
  const [draft, setDraft] = useState<CommandDraft | null>(null);
  const [draftKey, setDraftKey] = useState(0);
  const [toast, setToast] = useState<Toast | null>(null);
  const [sendId, setSendId] = useState<string | null>(null);
  /** Preso ao mundo onde começou: mudar de mundo fecha-o. */
  const [quick, setQuick] = useState<{ mode: Mode; worldId: string; run: number } | null>(null);
  const [tabs, setTabs] = useState<Tab[]>(() => {
    if (!main || !prefs.openGameOnStart) return [];
    const saved = root.tabs.map(t => ({ id: uid(), ...t }));
    return saved.length ? saved : [{ id: uid(), worldId: world.id, origin: GAME_URL }];
  });
  const [activeTab, setActiveTab] = useState(() => (tabs.find(t => t.worldId === world.id) ?? tabs[0])?.id ?? "");
  const [muted, setMuted] = useState(false);
  const [zoom, setZoom] = useState(1);
  const views = useRef(new Map<string, GameWebview>());
  const fired = useRef(new Set<string>());
  const detected = useRef(new Set<string>());
  const latest = useRef(root);
  useEffect(() => { latest.current = root; }, [root]);

  const showToast = useCallback((text: string, undo?: () => void) => setToast({ id: Date.now() + Math.random(), text, undo }), []);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), toast.undo ? 7000 : 4500);
    return () => clearTimeout(t);
  }, [toast]);

  const open = useCallback((p: PanelId | null) => { setDraft(null); setPanel(p); }, []);
  const beginQuick = useCallback((mode: Mode) => { setSendId(null); setDraft(null); setPanel(null); setQuick({ mode, worldId: world.id, run: Date.now() }); }, [world.id]);
  const goTo = useCallback((p: PanelId) => { if (!tools && p !== "settings") return; setDraft(null); if (p === "log") setLogFilter(null); setPanel(current => (current === p && main ? null : p)); }, [main, tools]);
  useEffect(() => { if (!tools) { setPanel(p => (p === "settings" ? p : null)); setSendId(null); setQuick(null); } }, [tools]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && main) setPanel(null); };
    window.addEventListener("keydown", onKey);
    const stops = main ? [window.tw2?.onShortcut(n => { const p = SHORTCUTS[n]; if (p) goTo(p); }), window.tw2?.onPanel(p => {
      if (!tools) return;
      const mode = QUICK_MODES.find(m => p === `quick:${m}`);
      if (mode) beginQuick(mode); else if (p in PANELS) open(p as PanelId);
    })] : [];
    return () => { window.removeEventListener("keydown", onKey); for (const stop of stops) stop?.(); };
  }, [main, tools, goTo, open, beginQuick]);
  const [update, setUpdate] = useState<string | null>(null);
  useEffect(() => {
    if (!main) return;
    void window.tw2?.checkUpdate().then(setUpdate);
    return window.tw2?.onUpdate(setUpdate);
  }, [main]);
  const installUpdate = () => { void window.tw2?.installUpdate().then(ok => { if (!ok) { setUpdate(null); showToast("Não consegui instalar a atualização"); } }); };
  useEffect(() => { if (main) window.tw2?.setCloseToTray(prefs.closeToTray); }, [main, prefs.closeToTray]);
  useEffect(() => { if (main) window.tw2?.setEstratega(prefs.estratega); }, [main, prefs.estratega]);
  const { resume, summary, summaryHour, autostart } = prefs;
  useEffect(() => { if (main) window.tw2?.setOptions({ resume, summary, summaryHour, autostart }); }, [main, resume, summary, summaryHour, autostart]);
  useEffect(() => (main ? window.tw2?.onWorld(({ id, name }) => {
    const tab = [...views.current].find(([, view]) => view.getWebContentsId() === id)?.[0];
    if (tab) setTabs(t => t.map(x => (x.id === tab ? { ...x, name } : x)));
  }) : undefined), [main]);

  // Só a janela principal avisa, para não tocar duas vezes. Avisa sobre todos os mundos, não apenas o que está aberto.
  useEffect(() => {
    if (!main || !tools) return;
    const due = root.worlds.flatMap(w => dueAlarms(w.state, prefs, now, fired.current).map(d => ({ ...d, world: w })));
    if (!due.length) return;
    for (const { id, event, early, world: w } of due) {
      fired.current.add(id);
      const text = `${root.worlds.length > 1 ? `${w.name}: ` : ""}${early ? `${event.title} em ${duration(event.at - now)}` : event.title}`;
      window.tw2?.notify(text, event.detail);
      showToast(text);
      setRoot(r => inWorld(r, w.id, s => withLog(s, event.module, `Aviso: ${text} (${event.detail})`)));
    }
    const attack = due.some(d => d.event.module === "defense");
    if (prefs.sound && (attack || !isQuiet(prefs, now))) beep(attack || due.some(d => d.event.module === "commands"));
  }, [main, tools, now, root, prefs, showToast, setRoot]);

  // Guarda os separadores para os reabrir na próxima vez.
  useEffect(() => {
    if (!main || !prefs.openGameOnStart) return;
    const saved = tabs.map(({ worldId, origin, game, name }) => ({ worldId, origin, ...(game ? { game, ...(name ? { name } : {}) } : {}) }));
    setRoot(r => (JSON.stringify(r.tabs) === JSON.stringify(saved) ? r : { ...r, tabs: saved }));
  }, [main, tabs, prefs.openGameOnStart, setRoot]);
  // Um mundo apagado não pode deixar separadores órfãos.
  useEffect(() => {
    setTabs(t => (t.every(x => root.worlds.some(w => w.id === x.worldId)) ? t : t.map(x => (root.worlds.some(w => w.id === x.worldId) ? x : { ...x, worldId: root.worlds[0].id }))));
  }, [root.worlds]);

  const readTab = useCallback(async (tab: Tab): Promise<string> => {
    const page = views.current.get(tab.id);
    if (!page) return "Abre primeiro o jogo num separador";
    const found = parseDetected(await page.executeJavaScript(READ_SCRIPT).catch(() => null));
    if (!found) return "Ainda não encontrei aldeias. Entra num mundo e tenta outra vez";
    detected.current.add(tab.id);
    // Calculado fora do setRoot: pode criar um mundo, e o React pode repetir as funções de atualização.
    const result = applyDetected(latest.current, tab.worldId, found, Date.now());
    latest.current = result.root;
    setRoot(result.worldId !== tab.worldId && result.root.active === tab.worldId ? { ...result.root, active: result.worldId } : result.root);
    if (result.worldId !== tab.worldId) setTabs(t => t.map(x => (x.id === tab.id ? { ...x, worldId: result.worldId } : x)));
    return `${found.villages.length} ${found.villages.length === 1 ? "aldeia lida" : "aldeias lidas"} do jogo`;
  }, [setRoot]);
  // Com a deteção ligada, tenta de 5 em 5 segundos até ler cada separador uma vez.
  useEffect(() => {
    if (!main || !prefs.detect) return;
    const attempt = () => { for (const tab of tabs) if (!detected.current.has(tab.id)) void readTab(tab).then(m => { if (detected.current.has(tab.id)) showToast(m); }); };
    attempt();
    const t = setInterval(attempt, 5000);
    return () => clearInterval(t);
  }, [main, prefs.detect, tabs, readTab, showToast]);

  const ctx = useMemo<AppContext>(() => {
    const update = (fn: (s: State) => State) => setRoot(r => inWorld(r, world.id, fn));
    const selectWorld = (id: string) => {
      setRoot(r => ({ ...r, active: id }));
      setSendId(null);
      const tab = tabs.find(t => t.worldId === id);
      if (tab) setActiveTab(tab.id);
    };
    return {
      view, root, world, state, prefs, now, setRoot, update, selectWorld, logFilter, draft, open,
      setPrefs: change => setRoot(r => ({ ...r, prefs: { ...r.prefs, ...change } })),
      patch: (key, id, change) => update(s => ({ ...s, [key]: (s[key] as { id: string }[]).map(x => (x.id === id ? { ...x, ...change } : x)) })),
      add: (key, ...items) => update(s => ({ ...s, [key]: key === "trades" || key === "reports" ? [...items, ...s[key]] : [...s[key], ...items] })),
      remove: (key, id) => {
        const index = state[key].findIndex(x => x.id === id);
        if (index < 0) return;
        const item = state[key][index];
        update(s => ({ ...s, [key]: (s[key] as { id: string }[]).filter(x => x.id !== id) }));
        showToast("Removido", () => update(s => ((s[key] as { id: string }[]).some(x => x.id === id) ? s : { ...s, [key]: [...s[key].slice(0, index), item, ...s[key].slice(index)] })));
      },
      log: (module, text) => update(s => withLog(s, module, text)),
      toast: text => showToast(text),
      copy: (text, done) => { void copyText(text).then(ok => showToast(ok ? done : "Não consegui copiar")); },
      addWorld: () => {
        const w = newWorld(`Mundo ${root.worlds.length + 1}`);
        setRoot(r => ({ ...r, worlds: [...r.worlds, w], active: w.id }));
        if (main) { const id = uid(); setTabs(t => [...t, { id, worldId: w.id, origin: GAME_URL }]); setActiveTab(id); }
      },
      showLog: m => { setLogFilter(m); setPanel("log"); },
      planCommand: d => { setDraft(d); setDraftKey(k => k + 1); setPanel("commands"); },
      startSend: id => { if (main) { setQuick(null); setSendId(id); setPanel(null); } else showToast("O modo de envio abre na janela principal"); },
      // No painel destacado, abre na janela principal, por cima do jogo.
      startQuick: mode => { if (main) beginQuick(mode); else window.tw2?.showMain(`quick:${mode}`); },
      detectNow: () => {
        const tab = tabs.find(t => t.id === activeTab);
        if (!tab) { showToast(main ? "Abre primeiro o jogo num separador" : "Faz isto na janela principal"); return; }
        void readTab(tab).then(m => showToast(m));
      }
    };
  }, [view, main, root, world, state, prefs, now, tabs, activeTab, logFilter, draft, open, beginQuick, readTab, setRoot, showToast]);

  const register = useCallback((id: string, page: GameWebview | null) => { if (page) views.current.set(id, page); else views.current.delete(id); }, []);
  const onNavigate = useCallback((id: string, url: string) => {
    // Página nova: volta a detetar, pode ser outro mundo.
    detected.current.delete(id);
    const origin = gameOrigin(url), game = gameLink(url);
    setTabs(t => (t.some(x => x.id === id && (x.origin !== origin || x.game !== game)) ? t.map(x => (x.id === id ? { ...x, origin, game, name: game && game === x.game ? x.name : undefined } : x)) : t));
  }, []);
  const activate = (t: Tab) => { setActiveTab(t.id); setSendId(null); setRoot(r => (r.active === t.worldId ? r : { ...r, active: t.worldId })); };
  const newTab = () => { const t = { id: uid(), worldId: world.id, origin: GAME_URL }; setTabs(v => [...v, t]); setActiveTab(t.id); };
  const closeTab = (id: string) => {
    const index = tabs.findIndex(t => t.id === id);
    const rest = tabs.filter(t => t.id !== id);
    setTabs(rest);
    if (activeTab !== id) return;
    const next = rest[Math.min(index, rest.length - 1)];
    if (next) activate(next); else setActiveTab("");
  };
  const page = () => views.current.get(activeTab);
  const closeQuick = useCallback(() => setQuick(null), []);
  useEffect(() => { setQuick(q => (q && q.worldId !== world.id ? null : q)); }, [world.id]);
  const closeSend = useCallback(() => setSendId(null), []);
  const red = new Set(root.worlds.filter(w => moduleStatus(w.state, "defense", now).dot === "red").map(w => w.id));
  const shown = panel ? PANELS[panel] : null;
  const Panel = shown?.view;

  return <Ctx.Provider value={ctx}>
    <div className="titlebar">
      {main ? <div className="tabs" role="tablist">{tabs.map(t => {
        const name = t.name ?? root.worlds.find(w => w.id === t.worldId)?.name ?? "Mundo";
        return <div key={t.id} className={`tab ${t.id === activeTab ? "active" : ""}`}>
          <button role="tab" aria-selected={t.id === activeTab} className="tab-name" title={name} onClick={() => activate(t)}><i className={`dot ${tools && red.has(t.worldId) ? "red" : "green"}`}/><span>{name}</span></button>
          <button className="tab-close" title="Fechar separador" aria-label={`Fechar ${name}`} onClick={() => closeTab(t.id)}><X size={13}/></button>
        </div>;
      })}<button className="icon" title="Novo separador" aria-label="Novo separador" onClick={newTab}><Plus size={16}/></button></div> : <b className="app-name">TW2 Companion</b>}
      <div className="title-tools">
        {update && <button className="small primary update" title="Fecha a app, instala e volta a abrir" onClick={installUpdate}>Atualizar para {update}</button>}
        {main && <>
          <button className="icon" title="Voltar atrás" aria-label="Voltar atrás" disabled={!activeTab} onClick={() => page()?.goBack()}><ChevronLeft size={16}/></button>
          <button className="icon" title="Recarregar o jogo" aria-label="Recarregar o jogo" disabled={!activeTab} onClick={() => page()?.reload()}><RotateCw size={14}/></button>
          <button className="icon" title="Diminuir zoom" aria-label="Diminuir zoom" onClick={() => setZoom(z => Math.max(0.5, +(z - 0.1).toFixed(1)))}><Minus size={14}/></button>
          <button className="zoom" title="Repor zoom" onClick={() => setZoom(1)}>{Math.round(zoom * 100)}%</button>
          <button className="icon" title="Aumentar zoom" aria-label="Aumentar zoom" onClick={() => setZoom(z => Math.min(2, +(z + 0.1).toFixed(1)))}><Plus size={14}/></button>
          <button className="icon" title={muted ? "Ligar som do jogo" : "Silenciar o jogo"} aria-label={muted ? "Ligar som do jogo" : "Silenciar o jogo"} onClick={() => setMuted(!muted)}>{muted ? <VolumeX size={16}/> : <Volume2 size={16}/>}</button>
          {tools && <button className="icon" title="Abrir o painel noutra janela" aria-label="Abrir o painel noutra janela" onClick={() => { window.tw2?.openWindow("panel"); setPanel(null); }}><PanelRight size={16}/></button>}
        </>}
        {tools && <><button className="icon" title="Mini contador sempre visível" aria-label="Mini contador" onClick={() => window.tw2?.openWindow("mini")}><PictureInPicture2 size={16}/></button>
        <button className={`icon ${panel === "log" ? "on" : ""}`} title="Histórico" aria-label="Histórico" onClick={() => goTo("log")}><History size={16}/></button></>}
        <button className={`icon ${panel === "settings" ? "on" : ""}`} title="Definições" aria-label="Definições" onClick={() => goTo("settings")}><Settings size={16}/></button>
      </div>
    </div>
    {tools && <nav className="menubar">
      <div className="menu-items">
        <button className={panel === "overview" ? "on" : ""} title="Visão geral (Ctrl+0)" aria-label="Visão geral" onClick={() => goTo("overview")}><LayoutGrid size={16}/></button>
        {MODULES.map((m, i) => {
          const s = moduleStatus(state, m, now);
          return <button key={m} className={panel === m ? "on" : ""} title={`${s.text} (Ctrl+${i + 1})`} onClick={() => goTo(m)}><i className={`dot ${s.dot}`}/>{MODULE_LABEL[m]}</button>;
        })}
        {EXTRA.map(p => <button key={p} className={panel === p ? "on" : ""} onClick={() => goTo(p)}>{PANELS[p].title}</button>)}
      </div>
      <select className="world" aria-label="Mundo ativo" title="Mundo ativo" value={world.id} onChange={e => (e.target.value === "+" ? ctx.addWorld() : ctx.selectWorld(e.target.value))}>
        {root.worlds.map(w => <option key={w.id} value={w.id}>{w.name}</option>)}<option value="+">Novo mundo…</option>
      </select>
    </nav>}
    <main className="stage">
      {tabs.map(t => <GameView key={t.id} id={t.id} origin={t.game ?? t.origin} active={t.id === activeTab} muted={muted} zoom={zoom} onNavigate={onNavigate} register={register}/>)}
      {main && !tabs.length && <div className="no-game"><b>Nenhum mundo aberto</b><button className="primary" onClick={newTab}>Abrir Tribal Wars 2</button></div>}
      {shown && Panel && <aside className={`drawer ${shown.wide ? "wide" : ""} ${main ? "" : "full"}`} aria-label={shown.title}>
        <header>{tools && panel !== "overview" && <button className="icon" title="Visão geral" aria-label="Voltar à visão geral" onClick={() => open("overview")}><ArrowLeft size={18}/></button>}
          <h2>{shown.title}</h2>{main && <button className="icon" title="Fechar (Esc)" aria-label="Fechar painel" onClick={() => open(null)}><X size={18}/></button>}</header>
        <div className="drawer-body" key={`${world.id}:${panel}:${panel === "commands" ? draftKey : ""}`}><Panel/></div>
      </aside>}
      {sendId && <SendMode key={sendId} id={sendId} onClose={closeSend}/>}
      {quick && quick.worldId === world.id && <QuickMode key={quick.run} mode={quick.mode} onClose={closeQuick}/>}
      {toast && <div className="toast" role="status" key={toast.id}><span>{toast.text}</span>{toast.undo && <button className="link" onClick={() => { toast.undo?.(); setToast(null); }}>Anular</button>}</div>}
    </main>
  </Ctx.Provider>;
}
