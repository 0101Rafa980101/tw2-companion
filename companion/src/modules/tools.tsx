import { useEffect, useRef, useState } from "react";
import { Crosshair, Minus, Plus } from "lucide-react";
import { useApp } from "../ctx";
import { UNIT, UNITS, armyTotals, barbarianMs, coords, distance, parseCoords, samePoint, slowest, toPlane, travelMs } from "../lib/game";
import type { Army, Point, UnitId } from "../lib/game";
import { playerAt } from "../lib/planning";
import { uid } from "../lib/store";
import { duration } from "../lib/time";
import { fieldsText } from "../status";
import { ArmyInput, CoordInput, DeleteButton, Empty, Field, NumberInput, Section, UnitSelect } from "../ui";

/** Cores distinguíveis entre si, também para quem não distingue verde de vermelho; a forma quadrada separa-as dos estados. */
const TRIBE_COLORS = ["#d95926", "#3987e5", "#199e70"];
const OTHER_TRIBES = "#8a8a8a";
const fmt = (n: number) => n.toLocaleString("pt-PT");

export function CalculatorPanel() {
  const { state } = useApp();
  const [a, setA] = useState(state.villages[0] ? coords(state.villages[0]) : "");
  const [b, setB] = useState("");
  const [army, setArmy] = useState<Army>({});
  const [loot, setLoot] = useState(1000);
  const [unit, setUnit] = useState<UnitId>("light");
  const p = parseCoords(a), q = parseCoords(b);
  const d = p && q ? distance(p, q, state.settings.distanceMode) : null;
  const total = armyTotals(army);
  const load = UNITS.find(u => u.id === unit)!.load;
  return <>
    <Section title="Tempo de viagem">
      <div className="form"><Field label="De"><CoordInput value={a} onChange={setA}/></Field><Field label="Para"><CoordInput value={b} onChange={setB}/></Field></div>
      {d !== null ? <><p className="caption">{fieldsText(d)}</p><table><thead><tr><th>Unidade</th><th>Normal</th><th>Ataque a bárbaros</th></tr></thead><tbody>{[...UNITS].sort((x, y) => x.speed - y.speed).map(u => <tr key={u.id}><td>{u.name}</td><td className="mono">{duration(travelMs(d, u.speed, state.settings))}</td><td className="mono">{duration(barbarianMs(d, { [u.id]: 1 }, state.settings))}</td></tr>)}</tbody></table></> : <Empty>Escreve duas coordenadas.</Empty>}
    </Section>
    <Section title="Saque"><div className="form">
      <Field label="Recursos a trazer"><NumberInput value={loot} max={1e9} onChange={setLoot}/></Field>
      <Field label="Unidade"><UnitSelect value={unit} onChange={setUnit}/></Field>
      <div className="result wide"><b>{load ? `${fmt(Math.ceil(loot / load))} unidades` : "Esta unidade não saqueia"}</b></div></div></Section>
    <Section title="Força de um exército"><ArmyInput army={army} onChange={setArmy}/>
      <div className="stats">{([["Ataque", total.attack], ["Defesa", total.def], ["Def. cavalaria", total.defCav], ["Def. arqueiros", total.defArcher], ["Saque", total.load], ["Provisões", total.food], ["Madeira", total.wood], ["Argila", total.clay], ["Ferro", total.iron]] as const).map(([label, n]) => <div key={label}><small>{label}</small><b>{fmt(n)}</b></div>)}</div>
      <p className="caption">Valores base, sem muralha, moral, sorte ou bónus. {slowest(army) && `Marcha à velocidade de ${slowest(army)!.name}.`}</p></Section>
  </>;
}

export function MapPanel() {
  const { state, now, add, remove, planCommand, toast } = useApp();
  const [layers, setLayers] = useState({ farm: true, players: true, zones: true });
  const [reach, setReach] = useState<UnitId | "">("");
  const [hours, setHours] = useState(2);
  const [zoneName, setZoneName] = useState("");
  const [zoneRadius, setZoneRadius] = useState(5);
  const mode = state.settings.distanceMode;
  const [center, setCenter] = useState<Point>(() => toPlane(state.villages[0] ?? state.targets[0] ?? { x: 500, y: 500 }, mode));
  const [scale, setScale] = useState(26);
  const [size, setSize] = useState({ w: 800, h: 600 });
  const [picked, setPicked] = useState<Point | null>(null);
  const [go, setGo] = useState("");
  const box = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; center: Point; moved: boolean } | null>(null);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const watch = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width, h: e.contentRect.height }));
    watch.observe(el);
    // Tem de ser não passivo para a roda aproximar em vez de deslocar o painel.
    const wheel = (e: WheelEvent) => { e.preventDefault(); setScale(s => Math.min(70, Math.max(3, s * (e.deltaY < 0 ? 1.15 : 1 / 1.15)))); };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => { watch.disconnect(); el.removeEventListener("wheel", wheel); };
  }, []);
  const place = (p: Point) => { const v = toPlane(p, mode); return { x: (v.x - center.x) * scale + size.w / 2, y: (v.y - center.y) * scale + size.h / 2 }; };
  const visible = (p: Point) => { const s = place(p); return s.x > -40 && s.y > -40 && s.x < size.w + 40 && s.y < size.h + 40; };
  const pick = (px: number, py: number) => {
    const v = { x: (px - size.w / 2) / scale + center.x, y: (py - size.h / 2) / scale + center.y };
    const y = Math.round(mode === "hex" ? v.y / Math.sqrt(0.75) : v.y);
    const x = Math.round(mode === "hex" ? v.x - (Math.abs(y) % 2) / 2 : v.x);
    setPicked(x >= 0 && y >= 0 && x <= 999 && y <= 999 ? { x, y } : null);
  };
  const step = [1, 2, 5, 10, 20, 50, 100].find(n => n * scale >= 60) ?? 100;
  const rowHeight = mode === "hex" ? Math.sqrt(0.75) : 1;
  const lines = (from: number, to: number) => { const out: number[] = []; for (let n = Math.max(0, Math.ceil(from / step) * step); n <= Math.min(999, to); n += step) out.push(n); return out; };
  const xs = lines(center.x - size.w / 2 / scale, center.x + size.w / 2 / scale);
  const ys = lines((center.y - size.h / 2 / scale) / rowHeight, (center.y + size.h / 2 / scale) / rowHeight);
  const near = picked && [...state.villages].map(v => ({ v, d: distance(v, picked, mode) })).sort((m, n) => m.d - n.d)[0];
  const known = picked && (state.villages.find(v => samePoint(v, picked)) ?? state.targets.find(t => samePoint(t, picked)));
  const goPoint = parseCoords(go);
  // Cor por tribo, pela ordem em que foram adicionadas; a partir da quarta ficam juntas em cinzento para não se confundirem.
  const tribes = [...new Set(state.players.filter(p => p.villages.length).map(p => p.tribe || "Sem tribo"))];
  const tribeColor = (tribe: string) => TRIBE_COLORS[tribes.indexOf(tribe || "Sem tribo")] ?? OTHER_TRIBES;
  const reachFields = reach ? (hours * 60 * state.settings.worldSpeed * state.settings.unitSpeed) / UNIT[reach].speed : 0;
  const owner = picked && playerAt(state.players, picked);
  const inZones = picked ? state.zones.filter(z => distance(z, picked, mode) <= z.radius) : [];
  return <div className="map-layout">
    <div className="bar"><form className="bar" onSubmit={e => { e.preventDefault(); if (goPoint) { setCenter(toPlane(goPoint, mode)); setPicked(goPoint); } }}><CoordInput value={go} onChange={setGo}/><button disabled={!goPoint}><Crosshair size={15}/> Ir</button></form>
      <button className="icon" aria-label="Afastar" title="Afastar" onClick={() => setScale(s => Math.max(3, s / 1.3))}><Minus size={15}/></button><button className="icon" aria-label="Aproximar" title="Aproximar" onClick={() => setScale(s => Math.min(70, s * 1.3))}><Plus size={15}/></button>
      <label className="check"><input type="checkbox" checked={layers.farm} onChange={e => setLayers({ ...layers, farm: e.target.checked })}/> Farm</label>
      <label className="check"><input type="checkbox" checked={layers.players} onChange={e => setLayers({ ...layers, players: e.target.checked })}/> Jogadores</label>
      <label className="check"><input type="checkbox" checked={layers.zones} onChange={e => setLayers({ ...layers, zones: e.target.checked })}/> Zonas</label>
      <label className="reach">Alcance <select value={reach} onChange={e => setReach(e.target.value as UnitId | "")}><option value="">Desligado</option>{UNITS.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}</select></label>
      {reach && <label className="reach"><NumberInput label="Horas de viagem" value={hours} min={0.1} max={200} step={0.5} onChange={setHours}/> h</label>}</div>
    <div className="map" ref={box}
      onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); drag.current = { x: e.clientX, y: e.clientY, center, moved: false }; }}
      onPointerMove={e => { const g = drag.current; if (!g) return; const dx = e.clientX - g.x, dy = e.clientY - g.y; if (Math.hypot(dx, dy) > 4) g.moved = true; if (g.moved) setCenter({ x: g.center.x - dx / scale, y: g.center.y - dy / scale }); }}
      onPointerUp={e => { if (drag.current && !drag.current.moved) { const r = e.currentTarget.getBoundingClientRect(); pick(e.clientX - r.left, e.clientY - r.top); } drag.current = null; }}
      onPointerCancel={() => { drag.current = null; }}>
      <svg width={size.w} height={size.h} role="img" aria-label="Mapa de aldeias, alvos e comandos">
        {xs.map(x => { const px = (x - center.x) * scale + size.w / 2; return <g key={`x${x}`}><line x1={px} x2={px} y1={0} y2={size.h}/><text x={px + 4} y={size.h - 6}>{x}</text></g>; })}
        {ys.map(y => { const py = (y * rowHeight - center.y) * scale + size.h / 2; return <g key={`y${y}`}><line y1={py} y2={py} x1={0} x2={size.w}/><text x={4} y={py - 4}>{y}</text></g>; })}
        {layers.zones && state.zones.map(z => { const s = place(z); return <g key={z.id}><circle className="zone" cx={s.x} cy={s.y} r={z.radius * scale}/><text className="name" x={s.x} y={s.y - z.radius * scale - 5} textAnchor="middle">{z.name}</text></g>; })}
        {reach && state.villages.map(v => { const s = place(v); return <circle key={`r${v.id}`} className="reach-ring" cx={s.x} cy={s.y} r={reachFields * scale}/>; })}
        {state.commands.filter(c => c.arriveAt > now).map(c => { const f = place(c.from), t = place(c.to); return <line key={c.id} className={`route ${c.type === "support" ? "support" : ""}`} x1={f.x} y1={f.y} x2={t.x} y2={t.y}/>; })}
        {state.incomings.filter(i => i.from && !i.resolved && i.arriveAt > now).map(i => { const f = place(i.from!), t = place(i.to); return <g key={i.id}><line className="route incoming" x1={f.x} y1={f.y} x2={t.x} y2={t.y}/><circle className="red" cx={f.x} cy={f.y} r={5}/></g>; })}
        {layers.players && state.players.flatMap(p => p.villages.filter(visible).map(v => { const s = place(v); const z = Math.max(6, Math.min(12, scale / 2.4)); return <rect key={`${p.id}${coords(v)}`} x={s.x - z / 2} y={s.y - z / 2} width={z} height={z} rx={1.5} fill={tribeColor(p.tribe)} stroke="#111612" strokeWidth={1}/>; }))}
        {layers.farm && state.targets.filter(visible).map(t => { const s = place(t); return <circle key={t.id} className={t.returnAt && t.returnAt > now ? "amber" : "green"} cx={s.x} cy={s.y} r={Math.max(3, Math.min(7, scale / 4))}/>; })}
        {state.villages.filter(visible).map(v => { const s = place(v); return <g key={v.id}><circle className="blue" cx={s.x} cy={s.y} r={Math.max(4, Math.min(9, scale / 3))}/>{scale > 12 && <text className="name" x={s.x} y={s.y - 13} textAnchor="middle">{v.name}</text>}</g>; })}
        {picked && <circle className="pick" cx={place(picked).x} cy={place(picked).y} r={Math.max(8, scale / 2)}/>}
      </svg>
    </div>
    {picked ? <div className="box"><div className="row"><div className="row-text"><b>{known?.name ?? owner?.name ?? "Campo"} <span className="mono">{coords(picked)}</span></b><small>{near ? `${fieldsText(near.d)} de ${near.v.name}` : "Adiciona uma aldeia para ver distâncias"}{owner?.tribe && ` · tribo ${owner.tribe}`}</small></div>
      <div className="row-actions">{!known && !owner && <button className="small" onClick={() => { add("targets", { id: uid(), ...picked, name: "Aldeia Bárbara", note: "", army: { light: 5 } }); toast("Alvo adicionado ao farm"); }}>Juntar ao farm</button>}
        <button className="small primary" onClick={() => planCommand({ to: picked, from: near?.v })}>Planear comando</button></div></div>
      {inZones.map(z => <div className="row" key={z.id}><div className="row-text"><b>{z.name}</b><small>Zona com raio de {z.radius} campos</small></div><DeleteButton label={`Apagar zona ${z.name}`} onClick={() => remove("zones", z.id)}/></div>)}
      <form className="row" onSubmit={e => { e.preventDefault(); add("zones", { id: uid(), ...picked, name: zoneName.trim() || "Zona", radius: zoneRadius }); setZoneName(""); toast("Zona marcada"); }}>
        <input aria-label="Nome da zona" value={zoneName} maxLength={60} placeholder="Marcar zona aqui: nome" onChange={e => setZoneName(e.target.value)}/><label className="reach">Raio <NumberInput label="Raio da zona em campos" value={zoneRadius} min={0.5} max={200} step={0.5} onChange={setZoneRadius}/></label><button className="small">Marcar</button></form></div>
      : <><p className="legend"><i className="dot blue"/> Tuas <i className="dot green"/> Farm livre <i className="dot amber"/> Tropas fora <i className="dot red"/> Ataques {tribes.slice(0, 3).map(t => <span key={t}><i className="square" style={{ background: tribeColor(t) }}/>{t}</span>)}{tribes.length > 3 && <span><i className="square" style={{ background: OTHER_TRIBES }}/>Outras tribos</span>}</p><p className="caption">Arrasta para mover, usa a roda para aproximar e clica num campo para ver distâncias, planear ou marcar uma zona.</p></>}
  </div>;
}
