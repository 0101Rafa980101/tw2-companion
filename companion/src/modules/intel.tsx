import { useMemo, useState } from "react";
import { Plus } from "lucide-react";
import { useApp } from "../ctx";
import { coords, extractCoords, parseCoords } from "../lib/game";
import { attackHours, weekly } from "../lib/planning";
import type { Week } from "../lib/planning";
import { uid } from "../lib/store";
import type { Player, Relation, ReportKind } from "../lib/store";
import { when } from "../lib/time";
import { CoordInput, DeleteButton, Empty, Field, NumberInput, Row, Section } from "../ui";

const fmt = (n: number) => n.toLocaleString("pt-PT");
const RELATION: Record<Relation, string> = { enemy: "Inimigo", ally: "Aliado", neutral: "Neutro" };
const KIND: Record<ReportKind, string> = { farm: "Farm", attack: "Ataque", defense: "Defesa" };

export function PlayersPanel() {
  const { state, add } = useApp();
  const [name, setName] = useState("");
  const [tribe, setTribe] = useState("");
  const [relation, setRelation] = useState<Relation>("enemy");
  const [text, setText] = useState("");
  const [query, setQuery] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const q = query.trim().toLowerCase();
  const shown = state.players.filter(p => !q || `${p.name} ${p.tribe} ${p.villages.map(coords).join(" ")}`.toLowerCase().includes(q));
  return <>
    <Section title="Novo jogador"><form className="form" onSubmit={e => { e.preventDefault(); if (!name.trim()) return; add("players", { id: uid(), name: name.trim(), tribe: tribe.trim(), relation, villages: extractCoords(text), note: "" }); setName(""); setText(""); }}>
      <Field label="Nome"><input value={name} maxLength={60} onChange={e => setName(e.target.value)}/></Field><Field label="Tribo"><input value={tribe} maxLength={30} onChange={e => setTribe(e.target.value)}/></Field>
      <Field label="Relação"><select value={relation} onChange={e => setRelation(e.target.value as Relation)}>{Object.entries(RELATION).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
      <Field label={`Aldeias (${extractCoords(text).length})`}><input value={text} placeholder="501|498 502|499" onChange={e => setText(e.target.value)}/></Field>
      <button className="primary" disabled={!name.trim()}><Plus size={15}/> Adicionar</button></form></Section>
    {state.players.length > 5 && <div className="bar"><input aria-label="Procurar jogador" value={query} placeholder="Procurar por nome, tribo ou coordenada" onChange={e => setQuery(e.target.value)}/></div>}
    <Section title="Jogadores" aside={<small>{shown.length}</small>}>{shown.length ? shown.map(p => <PlayerRow key={p.id} p={p} open={openId === p.id} onToggle={() => setOpenId(openId === p.id ? null : p.id)}/>) : <Empty>{q ? "Nada encontrado." : "Guarda aqui inimigos e aliados. Aparecem no mapa e são reconhecidos nos ataques que registares."}</Empty>}</Section>
  </>;
}

function PlayerRow({ p, open, onToggle }: { p: Player; open: boolean; onToggle: () => void }) {
  const { state, patch, remove } = useApp();
  const [text, setText] = useState(() => p.villages.map(coords).join(" "));
  const hours = attackHours(p, state.incomings);
  const attacks = hours.reduce((a, b) => a + b, 0);
  const top = hours.map((n, h) => ({ n, h })).filter(x => x.n).sort((a, b) => b.n - a.n).slice(0, 3);
  return <div><Row dot={p.relation === "enemy" ? "red" : p.relation === "ally" ? "blue" : "grey"} title={<>{p.name}{p.tribe && <span className="muted"> [{p.tribe}]</span>}</>}
    sub={<>{RELATION[p.relation]} · {p.villages.length} {p.villages.length === 1 ? "aldeia" : "aldeias"}{attacks > 0 && <><br/>{attacks} {attacks === 1 ? "ataque registado" : "ataques registados"}, visto às {top.map(x => `${String(x.h).padStart(2, "0")}h (${x.n})`).join(", ")}</>}{p.note && !open && <><br/>{p.note}</>}</>}>
    <button className="small" aria-expanded={open} onClick={onToggle}>{open ? "Fechar" : "Editar"}</button><DeleteButton onClick={() => remove("players", p.id)}/></Row>
    {open && <div className="edit"><div className="form"><Field label="Nome"><input value={p.name} maxLength={60} onChange={e => patch("players", p.id, { name: e.target.value })}/></Field><Field label="Tribo"><input value={p.tribe} maxLength={30} onChange={e => patch("players", p.id, { tribe: e.target.value })}/></Field>
      <Field label="Relação"><select value={p.relation} onChange={e => patch("players", p.id, { relation: e.target.value as Relation })}>{Object.entries(RELATION).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
      <Field label="Aldeias" wide><textarea rows={2} value={text} onChange={e => { setText(e.target.value); patch("players", p.id, { villages: extractCoords(e.target.value) }); }}/></Field>
      <Field label="Notas" wide><textarea rows={2} maxLength={2000} value={p.note} onChange={e => patch("players", p.id, { note: e.target.value })}/></Field></div></div>}
  </div>;
}

export function DiaryPanel() {
  const { state, now, add, remove } = useApp();
  const [kind, setKind] = useState<ReportKind>("attack");
  const [where, setWhere] = useState("");
  const [loot, setLoot] = useState(0);
  const [lost, setLost] = useState(0);
  const [killed, setKilled] = useState(0);
  const [note, setNote] = useState("");
  const day = new Date(now).toDateString();
  // Só recalcula quando os registos mudam ou o dia vira, não a cada segundo.
  const weeks = useMemo(() => weekly(state.reports, new Date(day).getTime()), [state.reports, day]);
  const point = parseCoords(where);
  const bad = where.trim() !== "" && !point;
  return <>
    <Section title="Registar"><form className="form" onSubmit={e => { e.preventDefault(); if (bad) return; add("reports", { id: uid(), at: Date.now(), kind, where: point, loot, lost, killed, note: note.trim() }); setWhere(""); setLoot(0); setLost(0); setKilled(0); setNote(""); }}>
      <Field label="Tipo"><select value={kind} onChange={e => setKind(e.target.value as ReportKind)}>{Object.entries(KIND).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field><Field label="Aldeia (opcional)"><CoordInput value={where} onChange={setWhere}/></Field>
      <Field label="Saque"><NumberInput value={loot} max={1e9} onChange={setLoot}/></Field><Field label="Perdi (provisões)"><NumberInput value={lost} max={1e9} onChange={setLost}/></Field>
      <Field label="Eliminei (provisões)"><NumberInput value={killed} max={1e9} onChange={setKilled}/></Field><Field label="Nota"><input value={note} maxLength={200} onChange={e => setNote(e.target.value)}/></Field>
      <button className="primary" disabled={bad}><Plus size={15}/> Registar</button></form></Section>
    {state.reports.length > 0 && <>
      <Columns title="Saque por semana" unit="recursos" weeks={weeks} series={[{ key: "loot", label: "Saque", color: "#3987e5" }]}/>
      <Columns title="Tropas por semana" unit="provisões" weeks={weeks} series={[{ key: "killed", label: "Eliminei", color: "#3987e5" }, { key: "lost", label: "Perdi", color: "#d95926" }]}/>
      <details className="table-view"><summary>Ver em tabela</summary><div className="box"><table><thead><tr><th>Semana de</th><th>Saque</th><th>Eliminei</th><th>Perdi</th></tr></thead><tbody>{weeks.map(w => <tr key={w.start}><td>{label(w.start)}</td><td>{fmt(w.loot)}</td><td>{fmt(w.killed)}</td><td>{fmt(w.lost)}</td></tr>)}</tbody></table></div></details>
    </>}
    <Section title="Registos" aside={<small>{state.reports.length}</small>}>{state.reports.length ? state.reports.slice(0, 200).map(r => <Row key={r.id} title={<>{KIND[r.kind]}{r.where && <span className="mono"> {coords(r.where)}</span>}</>} sub={`${when(r.at, now)} · saque ${fmt(r.loot)}${r.lost || r.killed ? ` · perdi ${fmt(r.lost)}, eliminei ${fmt(r.killed)}` : ""}${r.note ? ` · ${r.note}` : ""}`}><DeleteButton onClick={() => remove("reports", r.id)}/></Row>) : <Empty>Regista ataques, defesas e saques para veres a evolução por semana.</Empty>}</Section>
  </>;
}

const label = (t: number) => new Date(t).toLocaleDateString("pt-PT", { day: "2-digit", month: "2-digit" });
type Series = { key: "loot" | "lost" | "killed"; label: string; color: string };
function niceMax(n: number) {
  if (n <= 4) return 4;
  const p = 10 ** Math.floor(Math.log10(n));
  return [1, 2, 4, 5, 10].map(m => m * p).find(m => m >= n)!;
}

function Columns({ title, unit, weeks, series }: { title: string; unit: string; weeks: Week[]; series: Series[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 460, H = 150, left = 52, bottom = 22, top = 8;
  const max = niceMax(Math.max(...weeks.flatMap(w => series.map(s => w[s.key]))));
  const y = (n: number) => top + (H - top - bottom) * (1 - n / max);
  const band = (W - left) / weeks.length;
  const bar = Math.min(24, (band - 10) / series.length - 2);
  const w = hover === null ? null : weeks[hover];
  return <Section title={title} aside={series.length > 1 && <span className="legend">{series.map(s => <span key={s.key}><i style={{ background: s.color }}/>{s.label}</span>)}</span>}>
    <div className="chart" onMouseLeave={() => setHover(null)}><svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${title}, últimas ${weeks.length} semanas. Os valores estão na tabela.`}>
      {[0, 0.5, 1].map(f => <g key={f}><line x1={left} x2={W} y1={y(max * f)} y2={y(max * f)}/><text x={left - 6} y={y(max * f) + 4} textAnchor="end">{Intl.NumberFormat("pt-PT", { notation: max >= 10000 ? "compact" : "standard" }).format(max * f)}</text></g>)}
      {weeks.map((k, i) => { const x0 = left + band * i + (band - series.length * (bar + 2) + 2) / 2; return <g key={k.start}>
        {series.map((s, n) => { const h = y(0) - y(k[s.key]); const r = Math.min(4, h); const x = x0 + n * (bar + 2); return h > 0 && <path key={s.key} fill={s.color} opacity={hover === null || hover === i ? 1 : 0.5} d={`M${x},${y(0)}v${-(h - r)}q0,${-r} ${r},${-r}h${bar - 2 * r}q${r},0 ${r},${r}v${h - r}z`}/>; })}
        <text x={left + band * (i + 0.5)} y={H - 6} textAnchor="middle">{label(k.start)}</text>
        <rect x={left + band * i} y={0} width={band} height={H} fill="transparent" onMouseEnter={() => setHover(i)}/></g>; })}
    </svg>
    <p className="chart-tip">{w ? <><b>Semana de {label(w.start)}</b>{series.map(s => <span key={s.key}> · {s.label} {fmt(w[s.key])}</span>)}</> : <>Passa o rato numa semana. Valores em {unit}.</>}</p></div></Section>;
}
