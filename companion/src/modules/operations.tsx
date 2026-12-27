import { useMemo, useState } from "react";
import { Copy, Plus, Trash2 } from "lucide-react";
import { useApp } from "../ctx";
import { armyText, coords, extractCoords, parseCoords, samePoint } from "../lib/game";
import type { Army, Point } from "../lib/game";
import { LOYALTY_MAX, LOYALTY_MIN, claimCommands, conquestChance, coordinated, decodeShare, encodeShare, fakes, travel } from "../lib/planning";
import type { Leg, Shared } from "../lib/planning";
import { COMMAND_LABEL, uid } from "../lib/store";
import type { Command, CommandType } from "../lib/store";
import { HOUR, duration, fromInput, toInput, when } from "../lib/time";
import { ArmyInput, CoordInput, Empty, Field, NeedVillage, NumberInput, Row, Section } from "../ui";

const TABS = [["group", "Coordenado"], ["fakes", "Fakes"], ["window", "Janela"], ["conquest", "Conquista"], ["share", "Partilhar"]] as const;

export function OperationsPanel() {
  const [tab, setTab] = useState<(typeof TABS)[number][0]>("group");
  return <>
    <div className="subtabs" role="tablist">{TABS.map(([id, label]) => <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? "on" : ""} onClick={() => setTab(id)}>{label}</button>)}</div>
    {tab === "group" ? <Coordinated/> : tab === "fakes" ? <Fakes/> : tab === "window" ? <OnlineWindow/> : tab === "conquest" ? <Conquest/> : <Share/>}
  </>;
}

type Origin = { key: string; label: string; point: Point; player: string };
/** As tuas aldeias e as dos aliados que tens em Jogadores. */
function useOrigins(): Origin[] {
  const { state } = useApp();
  return useMemo(() => [
    ...state.villages.map(v => ({ key: v.id, label: `${v.name} (${coords(v)})`, point: { x: v.x, y: v.y }, player: "" })),
    ...state.players.filter(p => p.relation === "ally").flatMap(p => p.villages.map(v => ({ key: `${p.id}:${coords(v)}`, label: `${p.name} (${coords(v)})`, point: v, player: p.name })))
  ], [state.villages, state.players]);
}

type Line = { id: string; origin: string; type: CommandType; army: Army; offset: number };
function Coordinated() {
  const { state, now, add, toast } = useApp();
  const origins = useOrigins();
  const [target, setTarget] = useState("");
  const [at, setAt] = useState(() => toInput(Date.now() + 12 * HOUR));
  const [lines, setLines] = useState<Line[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const [gap, setGap] = useState(1);
  const [count, setCount] = useState(4);
  const to = parseCoords(target);
  const arrive = fromInput(at);
  const change = (id: string, c: Partial<Line>) => setLines(l => l.map(x => (x.id === id ? { ...x, ...c } : x)));
  const addLine = (type: CommandType, army: Army, times = 1) => {
    const last = lines.length ? Math.max(...lines.map(l => l.offset)) : -gap;
    const fresh = Array.from({ length: times }, (_, i): Line => ({ id: uid(), origin: origins[0]?.key ?? "", type, army, offset: +(last + gap * (i + 1)).toFixed(1) }));
    setLines(l => [...l, ...fresh]);
    if (times === 1) setOpen(fresh[0].id);
  };
  const plan = (l: Line): Command | null => {
    const origin = origins.find(o => o.key === l.origin);
    if (!to || arrive === null || !origin) return null;
    const leg: Leg = { village: { ...origin.point }, type: l.type, army: l.army, offset: l.offset * 1000, player: origin.player };
    return coordinated(to, arrive, [leg], state.settings)[0] ?? null;
  };
  const plans = lines.map(l => ({ l, c: plan(l) }));
  const ready = plans.flatMap(p => (p.c && p.c.arriveAt - p.c.travel > now ? [p.c] : []));
  if (!origins.length) return <NeedVillage/>;
  return <>
    <Section title="Alvo"><div className="form">
      <Field label="Destino"><CoordInput value={target} onChange={setTarget}/></Field>
      <Field label="Primeira chegada"><input type="datetime-local" step={1} value={at} onChange={e => setAt(e.target.value)}/></Field>
      <Field label="Segundos entre chegadas"><NumberInput value={gap} min={0} max={3600} step={0.1} onChange={setGap}/></Field>
      <Field label="Nobres no comboio"><NumberInput value={count} min={1} max={20} onChange={n => setCount(Math.floor(n))}/></Field>
      <button onClick={() => addLine("attack", {})}><Plus size={15}/> Ataque</button><button onClick={() => addLine("noble", { noble: 1 }, count)}><Plus size={15}/> Comboio de nobres</button>
    </div></Section>
    <Section title="Ataques" aside={lines.length > 0 && <button className="link" onClick={() => setLines([])}>Limpar</button>}>{plans.length ? plans.map(({ l, c }) => {
      const launch = c && c.arriveAt - c.travel;
      return <div key={l.id} className="leg"><div className="leg-main">
        <select aria-label="Origem" value={l.origin} onChange={e => change(l.id, { origin: e.target.value })}>{origins.map(o => <option key={o.key} value={o.key}>{o.label}</option>)}</select>
        <select aria-label="Tipo" value={l.type} onChange={e => change(l.id, { type: e.target.value as CommandType })}>{Object.entries(COMMAND_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        <label className="offset">+<NumberInput label="Segundos depois da primeira chegada" value={l.offset} max={86400} step={0.1} onChange={offset => change(l.id, { offset })}/>s</label>
        <button className="icon danger" aria-label="Remover ataque" title="Remover" onClick={() => setLines(x => x.filter(y => y.id !== l.id))}><Trash2 size={15}/></button></div>
        <div className="leg-info"><button className="link" aria-expanded={open === l.id} onClick={() => setOpen(open === l.id ? null : l.id)}>{armyText(l.army)}</button>
          <span className={launch !== null && launch <= now ? "warn" : "muted"}>{launch === null ? "Falta destino ou tropas" : launch <= now ? "Já não chega a tempo" : `Enviar ${when(launch, now)}`}</span></div>
        {open === l.id && <ArmyInput army={l.army} onChange={army => change(l.id, { army })}/>}
      </div>;
    }) : <Empty>Junta ataques e nobres. Cada um recebe a sua hora de envio para chegarem em sequência.</Empty>}</Section>
    <button className="primary block" disabled={!ready.length} onClick={() => { add("commands", ...ready); toast(`${ready.length} comandos na fila`); setLines(l => l.filter(x => !plans.some(p => p.l.id === x.id && p.c && ready.includes(p.c)))); }}>Pôr {ready.length} na fila de comandos</button>
    <p className="caption">As tuas aldeias geram avisos. As dos aliados ficam na fila só para partilhares o plano.</p>
  </>;
}

function useVillagePick() {
  const { state } = useApp();
  const [off, setOff] = useState<string[]>([]);
  const picked = state.villages.filter(v => !off.includes(v.id));
  const box = <div className="picks">{state.villages.map(v => <label className="check" key={v.id}><input type="checkbox" checked={!off.includes(v.id)} onChange={e => setOff(o => (e.target.checked ? o.filter(x => x !== v.id) : [...o, v.id]))}/> {v.name}</label>)}</div>;
  return [picked, box] as const;
}

function Fakes() {
  const { state, now, add, toast } = useApp();
  const [picked, box] = useVillagePick();
  const [text, setText] = useState("");
  const [army, setArmy] = useState<Army>({ ram: 1 });
  const [from, setFrom] = useState(() => toInput(Date.now() + HOUR / 4));
  const [to, setTo] = useState(() => toInput(Date.now() + 2 * HOUR));
  const [max, setMax] = useState(10);
  const [result, setResult] = useState<ReturnType<typeof fakes> | null>(null);
  const targets = useMemo(() => extractCoords(text), [text]);
  const a = fromInput(from), b = fromInput(to);
  const bad = a === null || b === null || a >= b || a < now - 60000;
  if (!state.villages.length) return <NeedVillage/>;
  return <>
    <Section title="Distribuir fakes"><div className="form">
      <Field label={`Alvos (${targets.length})`} wide><textarea rows={3} value={text} placeholder="Cola aqui as coordenadas" onChange={e => { setText(e.target.value); setResult(null); }}/></Field>
      <Field label="Enviar desde"><input type="datetime-local" step={1} value={from} onChange={e => { setFrom(e.target.value); setResult(null); }}/></Field>
      <Field label="Enviar até"><input type="datetime-local" step={1} value={to} onChange={e => { setTo(e.target.value); setResult(null); }}/></Field>
      <Field label="Máximo por aldeia"><NumberInput value={max} min={1} max={500} onChange={n => { setMax(Math.floor(n)); setResult(null); }}/></Field>
      <div className="wide">{box}</div>
      <div className="wide"><ArmyInput army={army} onChange={x => { setArmy(x); setResult(null); }}/></div>
      {bad && <p className="warn wide">A janela tem de começar agora ou depois, e acabar mais tarde do que começa.</p>}
      <button className="primary" disabled={bad || !targets.length || !picked.length || !Object.keys(army).length} onClick={() => { if (a !== null && b !== null) setResult(fakes(picked, targets, army, Math.max(a, Date.now()), b, max, state.settings)); }}>Distribuir</button>
    </div></Section>
    {result && <Section title="Resultado" aside={<small>{result.commands.length} fakes</small>}>
      {result.commands.map(c => <Row key={c.id} title={<span className="mono">{coords(c.from)} → {coords(c.to)}</span>} sub={`Enviar ${when(c.arriveAt - c.travel, now)} · chega ${when(c.arriveAt, now)}`}/>)}
      {result.skipped.length > 0 && <p className="caption warn">Sem aldeia disponível para {result.skipped.map(coords).join(", ")}. Aumenta o máximo por aldeia.</p>}
      <div className="bar pad"><button className="primary" disabled={!result.commands.length} onClick={() => { add("commands", ...result.commands); toast(`${result.commands.length} fakes na fila`); setResult(null); setText(""); }}>Pôr na fila</button></div>
    </Section>}
  </>;
}

function OnlineWindow() {
  const { state, now, planCommand } = useApp();
  const [text, setText] = useState("");
  const [army, setArmy] = useState<Army>({ ram: 1 });
  const [from, setFrom] = useState(() => toInput(Date.now()));
  const [to, setTo] = useState(() => toInput(Date.now() + 3 * HOUR));
  const [wantFrom, setWantFrom] = useState("");
  const [wantTo, setWantTo] = useState("");
  const targets = useMemo(() => extractCoords(text), [text]);
  const a = fromInput(from), b = fromInput(to), wa = fromInput(wantFrom), wb = fromInput(wantTo);
  const rows = a === null || b === null || a >= b ? [] : targets.flatMap(t => state.villages.filter(v => !samePoint(v, t)).flatMap(v => {
    const ms = travel(v, t, army, state.settings);
    if (ms === null) return [];
    // A janela de chegada que resulta de só poderes enviar entre A e B, cortada pelo que pretendes.
    const first = Math.max(a, now) + ms, last = b + ms;
    const lo = Math.max(first, wa ?? -Infinity), hi = Math.min(last, wb ?? Infinity);
    return last < first ? [] : [{ v, t, ms, lo, hi, fits: lo <= hi, first, last }];
  })).sort((x, y) => Number(y.fits) - Number(x.fits) || x.first - y.first);
  if (!state.villages.length) return <NeedVillage/>;
  return <>
    <Section title="Que ataques cabem enquanto estou online?"><div className="form">
      <Field label="Online desde"><input type="datetime-local" value={from} onChange={e => setFrom(e.target.value)}/></Field><Field label="Online até"><input type="datetime-local" value={to} onChange={e => setTo(e.target.value)}/></Field>
      <Field label="Chegar depois de (opcional)"><input type="datetime-local" value={wantFrom} onChange={e => setWantFrom(e.target.value)}/></Field><Field label="Chegar antes de (opcional)"><input type="datetime-local" value={wantTo} onChange={e => setWantTo(e.target.value)}/></Field>
      <Field label="Alvos" wide><textarea rows={2} value={text} placeholder="501|498 502|499" onChange={e => setText(e.target.value)}/></Field>
      <div className="wide"><ArmyInput army={army} onChange={setArmy}/></div>
    </div></Section>
    <Section title="Possibilidades" aside={<small>{rows.filter(r => r.fits).length} de {rows.length}</small>}>{rows.length ? rows.slice(0, 100).map(r => <Row key={`${r.v.id}${coords(r.t)}`} dim={!r.fits} dot={r.fits ? "green" : "grey"} title={<>{r.v.name} → <span className="mono">{coords(r.t)}</span></>}
      sub={r.fits ? `Viagem ${duration(r.ms)} · chega entre ${when(r.lo, now)} e ${when(r.hi, now)}` : `Só chega entre ${when(r.first, now)} e ${when(r.last, now)}`}>
      {r.fits && <button className="small" onClick={() => planCommand({ from: r.v, to: r.t, army, arriveAt: Math.ceil(r.lo / 1000) * 1000 + 60000 <= r.hi ? Math.ceil(r.lo / 1000) * 1000 + 60000 : r.hi })}>Planear</button>}</Row>) : <Empty>Indica alvos e tropas.</Empty>}</Section>
  </>;
}

function Conquest() {
  const [loyalty, setLoyalty] = useState(100);
  const worst = Math.ceil(loyalty / LOYALTY_MIN), best = Math.ceil(loyalty / LOYALTY_MAX);
  return <Section title="Nobres para conquistar"><div className="form"><Field label="Lealdade atual"><NumberInput value={loyalty} min={1} max={100} onChange={n => setLoyalty(Math.max(1, Math.floor(n)))}/></Field>
    <div className="result"><b>{best === worst ? best : `${best} a ${worst}`} nobres</b><small>{worst} garantem a conquista</small></div></div>
    <table><thead><tr><th>Nobres a chegar</th><th>Probabilidade</th></tr></thead><tbody>{Array.from({ length: worst - best + 1 }, (_, i) => best + i).map(n => <tr key={n}><td>{n}</td><td>{(conquestChance(loyalty, n) * 100).toLocaleString("pt-PT", { maximumFractionDigits: 1 })}%</td></tr>)}</tbody></table>
    <p className="caption">Cada nobre tira 20 a 35 de lealdade, segundo a ajuda oficial. Assumo que todos os valores são igualmente prováveis, que os nobres sobrevivem e que a lealdade não recupera entre ataques.</p></Section>;
}

function Share() {
  const { state, now, prefs, add, copy, toast } = useApp();
  const [what, setWhat] = useState({ commands: true, targets: false, players: false });
  const [code, setCode] = useState("");
  const [found, setFound] = useState<Shared | null>(null);
  const [error, setError] = useState("");
  const [me, setMe] = useState("");
  const open = state.commands.filter(c => !c.sent && c.arriveAt > now);
  // Quem recebe precisa de saber que os teus envios são teus.
  const mine = prefs.playerName.trim();
  const data = { commands: what.commands ? open.map(c => ({ ...c, player: c.player || mine })) : [], targets: what.targets ? state.targets : [], players: what.players ? state.players : [] };
  const total = data.commands.length + data.targets.length + data.players.length;
  const names = found ? [...new Set(found.commands.map(c => c.player).filter(Boolean))] : [];
  const read = () => {
    try {
      const shared = decodeShare(code);
      setFound(shared); setError("");
      const people = shared.commands.map(c => c.player);
      setMe(people.find(p => p && p.toLowerCase() === mine.toLowerCase()) ?? "");
    } catch { setFound(null); setError("Este texto não é um código válido, ou ficou cortado."); }
  };
  const load = () => {
    if (!found) return;
    const commands = claimCommands(found.commands, me, state.commands, now);
    const targets = found.targets.filter(t => ![...state.targets, ...state.villages].some(o => samePoint(o, t)));
    const players = found.players.filter(p => !state.players.some(o => o.name.toLowerCase() === p.name.toLowerCase()));
    add("commands", ...commands); add("targets", ...targets); add("players", ...players);
    toast(`Importados: ${commands.length} comandos, ${targets.length} alvos, ${players.length} jogadores`);
    setFound(null); setCode("");
  };
  return <>
    <Section title="Criar código"><div className="pad">
      <label className="check"><input type="checkbox" checked={what.commands} onChange={e => setWhat({ ...what, commands: e.target.checked })}/> Comandos por enviar ({open.length})</label>
      <label className="check"><input type="checkbox" checked={what.targets} onChange={e => setWhat({ ...what, targets: e.target.checked })}/> Alvos de farm ({state.targets.length})</label>
      <label className="check"><input type="checkbox" checked={what.players} onChange={e => setWhat({ ...what, players: e.target.checked })}/> Jogadores, sem as tuas notas ({state.players.length})</label>
      {what.commands && !mine && <p className="muted">Escreve o teu nome em Definições para os colegas saberem quais são os teus envios.</p>}
      <button className="primary" disabled={!total} onClick={() => copy(encodeShare(data), "Código copiado")}><Copy size={15}/> Copiar código</button>
      <p className="muted">Quem tiver o código vê tudo o que está lá dentro. Partilha só com quem confias.</p></div></Section>
    <Section title="Usar um código"><div className="pad">
      <textarea aria-label="Código recebido" rows={3} value={code} placeholder="TW2C1:…" onChange={e => { setCode(e.target.value); setFound(null); setError(""); }}/>
      {error && <p className="warn">{error}</p>}
      {!found ? <button disabled={!code.trim()} onClick={read}>Ler código</button> : <>
        <p>{found.commands.length} comandos, {found.targets.length} alvos, {found.players.length} jogadores.</p>
        {names.length > 0 && <Field label="Eu sou"><select value={me} onChange={e => setMe(e.target.value)}><option value="">Ninguém daqui: guardar tudo sem avisos</option>{names.map(n => <option key={n}>{n}</option>)}</select></Field>}
        <button className="primary" onClick={load}>Importar{me ? " só os meus envios" : ""}</button></>}
    </div></Section>
  </>;
}
