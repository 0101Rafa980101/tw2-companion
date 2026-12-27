import { useEffect, useRef, useState } from "react";
import { Download, History, Plus, Upload } from "lucide-react";
import { useApp } from "../ctx";
import { BUILDING_LEVELS } from "../lib/buildings";
import { RESOURCES, armyText, coords, parseCoords, samePoint } from "../lib/game";
import type { Resources } from "../lib/game";
import { stockNow, todo } from "../lib/planning";
import { MODULES, NO_RESOURCES, RESOURCE_LABEL, emptyState, parseBackup, storageFull, uid, upcomingEvents } from "../lib/store";
import type { AppSettings, Village } from "../lib/store";
import { duration, toInput, when } from "../lib/time";
import { MODULE_LABEL, moduleStatus } from "../status";
import { CoordInput, DeleteButton, Empty, Field, NumberInput, QuickButton, ResourceInputs, Row, Section, Toggle } from "../ui";

export function Overview() {
  const { state, now, update, open, showLog } = useApp();
  const events = upcomingEvents(state, now).slice(0, 8);
  const tasks = todo(state, now);
  return <>
    {!state.villages.length && <div className="hint">Começa por juntar as tuas aldeias: servem de origem para distâncias, tempos e mapa. <button className="link" onClick={() => open("villages")}>Adicionar aldeia</button></div>}
    {tasks.length > 0 && <QuickButton mode="all"/>}
    {tasks.length > 0 && <Section title="O que faço agora?" aside={<small>{tasks.length}</small>}>
      {tasks.slice(0, 7).map(t => <button className="row todo" key={t.key} onClick={() => open(t.module)}><i className={`dot ${(["red", "amber", "green", "grey"] as const)[t.urgency]}`}/>
        <span className="row-text"><b>{t.title}</b><small>{t.detail}</small></span>{t.at !== undefined && t.at > now && <span className="clock">{duration(t.at - now)}</span>}</button>)}
      {tasks.length > 7 && <p className="caption">E mais {tasks.length - 7} de menor urgência.</p>}
    </Section>}
    <div className="box modules">{MODULES.map(m => {
      const s = moduleStatus(state, m, now);
      return <div className="row" key={m}>
        <i className={`dot ${s.dot}`}/>
        <button className="row-text module-link" onClick={() => open(m)}><b>{MODULE_LABEL[m]}</b><small>{s.text}</small></button>
        <div className="row-actions">
          <button className="icon" title="Histórico" aria-label={`Histórico de ${MODULE_LABEL[m]}`} onClick={() => showLog(m)}><History size={15}/></button>
          <Toggle on={state.reminders[m]} label={`Avisos de ${MODULE_LABEL[m]}`} onChange={on => update(st => ({ ...st, reminders: { ...st.reminders, [m]: on } }))}/>
        </div>
      </div>;
    })}</div>
    <p className="caption">Os interruptores ligam os avisos de cada módulo. Estes painéis não jogam por ti: isso é só na Estratega TW2, dentro do jogo.</p>
    <Section title="A seguir">
      {events.length ? events.map(e => <Row key={e.key} dot={e.module === "defense" ? "red" : "green"} title={e.title} sub={`${e.detail} · ${when(e.at, now)}`}><span className="clock">{duration(e.at - now)}</span></Row>)
        : <Empty>Os próximos envios, chegadas e temporizadores aparecem aqui.</Empty>}
    </Section>
  </>;
}

export function LogPanel() {
  const { state, now, logFilter, showLog, update } = useApp();
  const rows = state.log.filter(l => !logFilter || l.module === logFilter);
  return <>
    <div className="bar"><select value={logFilter ?? ""} aria-label="Módulo" onChange={e => showLog(MODULES.find(m => m === e.target.value) ?? null)}>
      <option value="">Todos os módulos</option>{MODULES.map(m => <option key={m} value={m}>{MODULE_LABEL[m]}</option>)}</select>
      {rows.length > 0 && <button onClick={() => { if (confirm("Limpar o histórico mostrado?")) update(s => ({ ...s, log: s.log.filter(l => logFilter && l.module !== logFilter) })); }}>Limpar</button>}</div>
    <div className="box">{rows.length ? rows.map(l => <Row key={l.id} title={l.text} sub={`${MODULE_LABEL[l.module]} · ${when(l.at, now)}`}/>) : <Empty>Ainda não aconteceu nada.</Empty>}</div>
  </>;
}

export function VillagesPanel() {
  const { view, state, now, prefs, setPrefs, detectNow, add, patch, remove, toast } = useApp();
  const [name, setName] = useState("");
  const [where, setWhere] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const point = parseCoords(where);
  return <>
    <Section title="Ler do jogo">{prefs.detect
      ? <Row title="Deteção ligada" sub="Lê aldeias, recursos e produção quando entras num mundo. Não envia nada ao jogo.">
        {view === "main" && <button className="small" onClick={detectNow}>Ler agora</button>}<Toggle on label="Deteção das aldeias" onChange={() => setPrefs({ detect: false })}/></Row>
      : <div className="notice"><p>A app pode reconhecer as tuas aldeias e recursos sozinha, lendo o que o jogo já mostra no separador aberto.</p>
        <p><b>Risco:</b> as <a href="https://support.innogames.com/kb/TribalWars2/pt_PT/1542" target="_blank" rel="noreferrer">regras do jogo (§5)</a> proíbem scripts e não abrem exceção para os que só leem. O castigo pode ser o bloqueio permanente da conta.</p>
        <button className="primary" onClick={() => { setPrefs({ detect: true }); }}>Aceito o risco, ligar deteção</button></div>}
    </Section>
    <Section title="Nova aldeia"><form className="form" onSubmit={e => {
      e.preventDefault();
      if (!point) return;
      if (state.villages.some(v => samePoint(v, point))) { toast("Essa aldeia já está na lista"); return; }
      add("villages", { id: uid(), name: name.trim() || `Aldeia ${state.villages.length + 1}`, ...point, production: { ...NO_RESOURCES }, capacity: 0 });
      setName(""); setWhere("");
    }}>
      <Field label="Nome"><input value={name} maxLength={60} placeholder="R01" onChange={e => setName(e.target.value)}/></Field>
      <Field label="Coordenadas"><CoordInput value={where} onChange={setWhere}/></Field>
      <button className="primary" disabled={!point}><Plus size={15}/> Adicionar</button>
    </form></Section>
    <Section title="As minhas aldeias" aside={<small>{state.villages.length}</small>}>
      {state.villages.length ? state.villages.map(v => {
        const have = stockNow(v, now);
        const full = storageFull(v).sort((a, b) => a.at - b.at)[0];
        return <div key={v.id}><div className="row">
          <div className="row-text"><input className="plain" aria-label="Nome da aldeia" value={v.name} maxLength={60} onChange={e => patch("villages", v.id, { name: e.target.value })}/>
            {have && <small>{RESOURCES.map(([id, label]) => `${label} ${have[id].toLocaleString("pt-PT")}`).join(" · ")}{full && <><br/>{full.at <= now ? "Armazém cheio" : `Armazém cheio em ${duration(full.at - now)}`} ({RESOURCE_LABEL[full.id]})</>}</small>}</div>
          <span className="mono">{coords(v)}</span>
          <button className="small" aria-expanded={openId === v.id} onClick={() => setOpenId(openId === v.id ? null : v.id)}>Recursos</button><DeleteButton onClick={() => remove("villages", v.id)}/>
        </div>{openId === v.id && <VillageResources v={v}/>}</div>;
      }) : <Empty>Ainda não há aldeias.</Empty>}
    </Section>
  </>;
}

function VillageResources({ v }: { v: Village }) {
  const { patch, toast } = useApp();
  const [stock, setStock] = useState<Resources>(() => stockNow(v, Date.now()) ?? { ...NO_RESOURCES });
  const [production, setProduction] = useState(v.production);
  const [capacity, setCapacity] = useState(v.capacity);
  const level = (building: string, value: number) => BUILDING_LEVELS[building].findIndex(l => l[5] === value) + 1;
  const pick = (building: string, value: number, onPick: (n: number) => void) => <Field label={building}><select value={level(building, value)} onChange={e => onPick(BUILDING_LEVELS[building][Number(e.target.value) - 1]?.[5] ?? 0)}>
    <option value={0}>{value ? `Outro (${value.toLocaleString("pt-PT")})` : "Sem dados"}</option>{BUILDING_LEVELS[building].map((l, i) => <option key={i} value={i + 1}>Nível {i + 1} ({l[5].toLocaleString("pt-PT")}{building === "Armazém" ? "" : "/h"})</option>)}</select></Field>;
  return <div className="edit"><p className="caption top">O que tens agora</p><ResourceInputs value={stock} onChange={setStock}/>
    <div className="form">{pick("Bosque", production.wood, wood => setProduction({ ...production, wood }))}{pick("Poço de Argila", production.clay, clay => setProduction({ ...production, clay }))}
      {pick("Mina de Ferro", production.iron, iron => setProduction({ ...production, iron }))}{pick("Armazém", capacity, setCapacity)}
      <button className="primary" onClick={() => { patch("villages", v.id, { stock: { ...stock, at: Date.now() }, production, capacity }); toast("Recursos atualizados"); }}>Guardar</button></div>
    <p className="caption">Produção base, sem bónus nem velocidade do mundo.</p></div>;
}

function DiscordSection() {
  const { toast } = useApp();
  const [on, setOn] = useState(false);
  const [url, setUrl] = useState("");
  useEffect(() => { void window.tw2?.discordStatus().then(setOn); }, []);
  const save = async () => {
    if (!(await window.tw2?.discordSet(url))) { toast("Esse endereço não é de um webhook do Discord"); return; }
    setUrl(""); setOn(true);
    toast((await window.tw2?.discordTest()) ? "Ligado: vê a mensagem de teste no Discord" : "Guardado, mas o Discord não aceitou a mensagem de teste");
  };
  return <Section title="Avisos no Discord">
    {on ? <Row dot="green" title="Ligado" sub="Ataques a chegar e resumo do dia. Os ataques precisam dos Avisos ligados na Estratega TW2">
      <button className="small" onClick={() => void window.tw2?.discordTest().then(ok => toast(ok ? "Mensagem de teste enviada" : "O Discord não aceitou a mensagem"))}>Testar</button>
      <DeleteButton label="Desligar o Discord" onClick={() => void window.tw2?.discordSet(null).then(() => setOn(false))}/></Row>
      : <><Row title="Endereço do webhook" sub="No Discord: Definições do canal, Integrações, Webhooks, Novo webhook, Copiar URL"><input aria-label="Endereço do webhook" type="password" placeholder="https://discord.com/api/webhooks/…" value={url} onChange={e => setUrl(e.target.value)}/><button className="small" disabled={!url.trim()} onClick={() => void save()}>Ligar</button></Row></>}
    <p className="caption">Usa um canal só teu: as mensagens dizem que aldeias estão a ser atacadas. O endereço fica cifrado neste computador e não entra nas cópias.</p>
  </Section>;
}

function PreviousRows() {
  const { toast } = useApp();
  const [old, setOld] = useState<{ app: string | null; estratega: string | null; script: string } | null>(null);
  const load = () => { void window.tw2?.previous().then(setOld); };
  useEffect(load, []);
  if (!old) return null;
  return <>
    <Row title={`Estratega TW2 ${old.script}`} sub={old.estratega ? "Se esta versão tiver problemas, volta à que veio com a aplicação" : "A que vem com a aplicação"}>
      {old.estratega && <button className="small" onClick={() => void window.tw2?.goBack("estratega").then(ok => { load(); toast(ok ? "Recarrega o jogo para usar a versão anterior" : "Não consegui voltar atrás"); })}>Voltar à {old.estratega}</button>}</Row>
    {old.app && <Row title="Versão anterior da aplicação" sub="Fecha, instala e volta a abrir. Os dados ficam"><button className="small" onClick={() => { if (confirm(`Voltar à versão ${old.app}?`)) void window.tw2?.goBack("app").then(ok => { if (!ok) toast("Não consegui voltar atrás"); }); }}>Voltar à {old.app}</button></Row>}
  </>;
}

export function SettingsPanel() {
  const { root, world, state, prefs, setPrefs, setRoot, update, selectWorld, addWorld, toast } = useApp();
  const file = useRef<HTMLInputElement>(null);
  const s = state.settings;
  const set = (change: Partial<AppSettings>) => update(st => ({ ...st, settings: { ...st.settings, ...change } }));
  const hours = Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{String(h).padStart(2, "0")}:00</option>);
  const exportFile = () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(root, null, 2)], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `tw2-companion-${toInput(Date.now()).slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  };
  return <>
    <Section title="Mundos" aside={<button className="link" onClick={addWorld}>Novo mundo</button>}>{root.worlds.map(w => <div className="row" key={w.id}>
      <i className={`dot ${w.id === world.id ? "blue" : "grey"}`}/>
      <input className="plain" aria-label="Nome do mundo" maxLength={40} value={w.name} onChange={e => { const name = e.target.value; setRoot(r => ({ ...r, worlds: r.worlds.map(x => (x.id === w.id ? { ...x, name } : x)) })); }}/>
      {w.id === world.id ? <small className="muted">Ativo</small> : <button className="small" onClick={() => selectWorld(w.id)}>Usar</button>}
      {root.worlds.length > 1 && <DeleteButton label={`Apagar ${w.name}`} onClick={() => {
        if (!confirm(`Apagar ${w.name} com as suas aldeias, listas e notas? Não dá para anular.`)) return;
        setRoot(r => { const worlds = r.worlds.filter(x => x.id !== w.id); return worlds.length ? { ...r, worlds, active: r.active === w.id ? worlds[0].id : r.active } : r; });
      }}/>}
    </div>)}</Section>
    {prefs.tools && <><Section title={`Regras de ${world.name}`}><div className="form">
      <Field label="Velocidade do mundo"><NumberInput value={s.worldSpeed} min={0.1} max={100} step={0.1} onChange={worldSpeed => set({ worldSpeed })}/></Field>
      <Field label="Velocidade das unidades"><NumberInput value={s.unitSpeed} min={0.1} max={100} step={0.1} onChange={unitSpeed => set({ unitSpeed })}/></Field>
      <Field label="Ataques a bárbaros (vezes mais rápidos)"><NumberInput value={s.barbarianSpeed} min={0.1} max={100} step={0.1} onChange={barbarianSpeed => set({ barbarianSpeed })}/></Field>
      <Field label="Cálculo de distância"><select value={s.distanceMode} onChange={e => set({ distanceMode: e.target.value === "square" ? "square" : "hex" })}><option value="hex">Mapa hexagonal</option><option value="square">Grelha quadrada</option></select></Field>
      <Field label="Recursos por mercador"><NumberInput value={s.merchantCapacity} min={1} onChange={n => set({ merchantCapacity: Math.floor(n) })}/></Field>
    </div><p className="caption">Compara um tempo de viagem com o do jogo. Se não bater certo, ajusta aqui: muda em todos os módulos.</p></Section>
    <Section title="Avisos">
      <Row title="Antecedência" sub="Minutos antes de um envio, de um ataque ou do armazém encher"><NumberInput label="Antecedência em minutos" value={prefs.alarmLead} max={120} onChange={alarmLead => setPrefs({ alarmLead })}/></Row>
      <Row title="Som"><Toggle on={prefs.sound} label="Som dos avisos" onChange={sound => setPrefs({ sound })}/></Row>
      <Row title="Horário de silêncio" sub="Só os ataques a chegar fazem som">
        {prefs.quiet && <><select aria-label="Silêncio desde" value={prefs.quietFrom} onChange={e => setPrefs({ quietFrom: Number(e.target.value) })}>{hours}</select><select aria-label="Silêncio até" value={prefs.quietTo} onChange={e => setPrefs({ quietTo: Number(e.target.value) })}>{hours}</select></>}
        <Toggle on={prefs.quiet} label="Horário de silêncio" onChange={quiet => setPrefs({ quiet })}/></Row>
    </Section></>}
    <Section title="Estratega TW2">
      <Row title="Abrir a Estratega TW2 no jogo" sub="O botão com a coroa, no lado do jogo. Ao mudar, recarrega o separador"><Toggle on={prefs.estratega} label="Abrir a Estratega TW2 no jogo" onChange={estratega => setPrefs({ estratega })}/></Row>
      <Row title="Voltar a ligar o que estava ligado" sub="Depois de recarregar, atualizar ou reabrir. Parar tudo: botão direito no ícone junto ao relógio"><Toggle on={prefs.resume} label="Voltar a ligar o que estava ligado" onChange={resume => setPrefs({ resume })}/></Row>
      <Row title="Resumo do dia" sub="Farm, construções, pontos e tropas, num aviso">
        {prefs.summary && <select aria-label="Hora do resumo" value={prefs.summaryHour} onChange={e => setPrefs({ summaryHour: Number(e.target.value) })}>{hours}</select>}
        <Toggle on={prefs.summary} label="Resumo do dia" onChange={summary => setPrefs({ summary })}/></Row>
      <Row title="Cópias das definições" sub="Uma por dia, das últimas duas semanas. Repõem-se em Guardar definições, no jogo"><button className="small" onClick={() => window.tw2?.openCopies()}>Abrir pasta</button></Row>
      <p className="caption">Na primeira vez está tudo desligado: és tu que ligas cada parte. Jogam por ti, e as regras do jogo proíbem isso, com risco de bloqueio da conta. Não uses a extensão do browser ao mesmo tempo no mesmo mundo.</p>
    </Section>
    <DiscordSection/>
    <Section title="Aplicação">
      <Row title="Abrir com o Windows" sub="Abre logo no mundo onde estavas"><Toggle on={prefs.autostart} label="Abrir com o Windows" onChange={autostart => setPrefs({ autostart })}/></Row>
      <Row title="Mostrar a barra de planeamento" sub="Farm, Mercado, Mapa e os outros painéis antigos, com os avisos deles. Os dados ficam guardados"><Toggle on={prefs.tools} label="Mostrar a barra de planeamento" onChange={tools => setPrefs({ tools })}/></Row>
      <Row title="Continuar junto ao relógio ao fechar" sub="Mantém os avisos ligados. Para sair: botão direito no ícone"><Toggle on={prefs.closeToTray} label="Continuar junto ao relógio" onChange={closeToTray => setPrefs({ closeToTray })}/></Row>
      <Row title="Abrir o jogo ao iniciar" sub="Com os separadores da última vez"><Toggle on={prefs.openGameOnStart} label="Abrir o jogo ao iniciar" onChange={openGameOnStart => setPrefs({ openGameOnStart })}/></Row>
      <Row title="O meu nome no jogo" sub="Para reconhecer os teus envios em planos partilhados"><input aria-label="O meu nome no jogo" maxLength={60} value={prefs.playerName} onChange={e => setPrefs({ playerName: e.target.value })}/></Row>
    </Section>
    {(prefs.templates.length > 0 || prefs.buildPlans.length > 0) && <Section title="Modelos guardados">
      {prefs.templates.map(t => <Row key={t.id} title={t.name} sub={armyText(t.army)}><DeleteButton label={`Apagar modelo ${t.name}`} onClick={() => setPrefs({ templates: prefs.templates.filter(x => x.id !== t.id) })}/></Row>)}
      {prefs.buildPlans.map(t => <Row key={t.id} title={t.name} sub={`Plano de construção com ${t.steps.length} passos`}><DeleteButton label={`Apagar plano ${t.name}`} onClick={() => setPrefs({ buildPlans: prefs.buildPlans.filter(x => x.id !== t.id) })}/></Row>)}
    </Section>}
    <Section title="Dados neste computador"><div className="bar pad">
      <button onClick={exportFile}><Download size={15}/> Guardar cópia</button>
      <button onClick={() => file.current?.click()}><Upload size={15}/> Repor cópia</button>
      <button className="danger-text" onClick={() => { if (confirm(`Apagar aldeias, listas, notas e histórico de ${world.name}? Não dá para anular.`)) { update(() => ({ ...emptyState(), settings: s })); toast("Dados apagados"); } }}>Limpar {world.name}</button>
      <input ref={file} type="file" accept="application/json,.json" hidden onChange={async e => {
        const chosen = e.target.files?.[0];
        e.target.value = "";
        if (!chosen) return;
        try {
          const next = parseBackup(await chosen.text());
          // Uma cópia vinda de fora não pode ligar a deteção por ti.
          if (confirm("Substituir todos os mundos e preferências pelos desta cópia?")) { setRoot(r => ({ ...next, prefs: { ...next.prefs, detect: r.prefs.detect } })); toast("Cópia reposta"); }
        } catch { toast("Esse ficheiro não é uma cópia do TW2 Companion"); }
      }}/>
    </div></Section>
    <Section title="Atualizações"><Row title={`Versão ${__APP_VERSION__}`} sub="As versões novas instalam-se quando abres a app. Com ela aberta, aparece um botão no topo.">
      <button className="small" onClick={() => void window.tw2?.checkUpdate().then(v => toast(v ? `Versão ${v} pronta: usa o botão no topo` : "Já tens a versão mais recente"))}>Procurar agora</button></Row><PreviousRows/></Section>
    <p className="caption">TW2 Companion {__APP_VERSION__}. A palavra-passe é escrita no site do jogo; esta aplicação não a lê.</p>
  </>;
}
