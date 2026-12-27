import { useState } from "react";
import type { ReactNode } from "react";
import { Trash2, Zap } from "lucide-react";
import { UNITS, coords, parseCoords } from "./lib/game";
import type { Army, Point, UnitId } from "./lib/game";
import { QUICK_LABEL } from "./lib/quick";
import type { QuickMode } from "./lib/quick";
import { RESOURCES } from "./lib/game";
import type { Resources } from "./lib/game";
import { uid } from "./lib/store";
import { parseDuration } from "./lib/time";
import { useApp } from "./ctx";

export function Section({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) {
  return <section className="section"><header><h3>{title}</h3>{aside}</header><div className="box">{children}</div></section>;
}
export function Row({ dot, title, sub, children, dim }: { dot?: "green" | "red" | "amber" | "grey" | "blue"; title: ReactNode; sub?: ReactNode; children?: ReactNode; dim?: boolean }) {
  return <div className={`row ${dim ? "dim" : ""}`}>
    {dot && <i className={`dot ${dot}`}/>}
    <div className="row-text"><b>{title}</b>{sub && <small>{sub}</small>}</div>
    {children && <div className="row-actions">{children}</div>}
  </div>;
}
export function Field({ label, children, wide }: { label: string; children: ReactNode; wide?: boolean }) {
  return <label className={`field ${wide ? "wide" : ""}`}><span>{label}</span>{children}</label>;
}
export const Empty = ({ children }: { children: ReactNode }) => <p className="empty">{children}</p>;

export function Toggle({ on, label, onChange }: { on: boolean; label: string; onChange: (on: boolean) => void }) {
  return <button type="button" role="switch" aria-checked={on} aria-label={label} title={label} className={`toggle ${on ? "on" : ""}`} onClick={() => onChange(!on)}><i/></button>;
}
export function DeleteButton({ onClick, label = "Remover" }: { onClick: () => void; label?: string }) {
  return <button type="button" className="icon danger" title={label} aria-label={label} onClick={onClick}><Trash2 size={15}/></button>;
}
export function NumberInput({ value, onChange, min = 0, max = 1e6, step = 1, label }: { value: number; onChange: (n: number) => void; min?: number; max?: number; step?: number; label?: string }) {
  // Texto próprio enquanto se escreve, para poder apagar tudo ou passar por valores fora dos limites.
  const [draft, setDraft] = useState<string | null>(null);
  return <input type="number" aria-label={label} min={min} max={max} step={step} value={draft ?? value}
    onChange={e => {
      setDraft(e.target.value);
      const n = Number(e.target.value);
      if (e.target.value !== "" && Number.isFinite(n) && n >= min && n <= max) onChange(n);
    }}
    onBlur={() => setDraft(null)}/>;
}
export function ArmyInput({ army, onChange }: { army: Army; onChange: (a: Army) => void }) {
  return <><TemplateBar army={army} onApply={onChange}/><div className="army">{UNITS.map(u => <label key={u.id} title={`${u.name} · ${u.speed} min/campo · saque ${u.load}`}>
    <span>{u.name}</span>
    <NumberInput label={u.name} value={army[u.id] ?? 0} onChange={n => {
      const next = { ...army };
      if (n > 0) next[u.id] = Math.floor(n); else delete next[u.id];
      onChange(next);
    }}/>
  </label>)}</div></>;
}
function TemplateBar({ army, onApply }: { army: Army; onApply: (a: Army) => void }) {
  const { prefs, setPrefs, toast } = useApp();
  const [name, setName] = useState<string | null>(null);
  const save = () => {
    const clean = name?.trim();
    if (!clean) return;
    const same = prefs.templates.find(t => t.name.toLowerCase() === clean.toLowerCase());
    setPrefs({ templates: same ? prefs.templates.map(t => (t.id === same.id ? { ...t, army } : t)) : [...prefs.templates, { id: uid(), name: clean, army }] });
    toast(same ? `Modelo ${clean} atualizado` : `Modelo ${clean} guardado`);
    setName(null);
  };
  return <div className="templates">
    <select aria-label="Aplicar modelo de tropas" value="" disabled={!prefs.templates.length} onChange={e => { const t = prefs.templates.find(x => x.id === e.target.value); if (t) onApply(t.army); }}>
      <option value="">{prefs.templates.length ? "Aplicar modelo…" : "Ainda sem modelos"}</option>{prefs.templates.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
    </select>
    {name === null ? <button type="button" className="small" disabled={!Object.keys(army).length} onClick={() => setName("")}>Guardar como modelo</button>
      // Não é um <form>: isto aparece dentro de outros formulários.
      : <><input autoFocus aria-label="Nome do modelo" placeholder="Nome" maxLength={40} value={name} onChange={e => setName(e.target.value)} onKeyDown={e => {
        if (e.key === "Enter") { e.preventDefault(); save(); }
        if (e.key === "Escape") { e.stopPropagation(); setName(null); }
      }}/><button type="button" className="small primary" disabled={!name.trim()} onClick={save}>Guardar</button></>}
  </div>;
}
/** Botão que abre o modo rápido de um módulo. */
export function QuickButton({ mode }: { mode: QuickMode }) {
  const { startQuick } = useApp();
  return <button className="block quick-open" onClick={() => startQuick(mode)}><Zap size={15}/> {QUICK_LABEL[mode]}</button>;
}
export function ResourceInputs({ value, onChange }: { value: Resources; onChange: (r: Resources) => void }) {
  return <div className="form three">{RESOURCES.map(([id, label]) => <Field key={id} label={label}><NumberInput value={value[id]} max={1e9} onChange={n => onChange({ ...value, [id]: Math.floor(n) })}/></Field>)}</div>;
}
export function VillageSelect({ value, onChange, none }: { value: string; onChange: (id: string) => void; none?: string }) {
  const { state } = useApp();
  return <select value={value} onChange={e => onChange(e.target.value)}>
    {(none || !state.villages.length) && <option value="">{none ?? "Adiciona uma aldeia primeiro"}</option>}
    {state.villages.map(v => <option key={v.id} value={v.id}>{v.name} ({coords(v)})</option>)}
  </select>;
}
export function UnitSelect({ value, onChange }: { value: UnitId; onChange: (id: UnitId) => void }) {
  return <select value={value} onChange={e => onChange(e.target.value as UnitId)}>{UNITS.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}</select>;
}
export function CoordInput({ value, onChange, placeholder = "501|498" }: { value: string; onChange: (s: string) => void; placeholder?: string }) {
  const bad = value.trim() !== "" && !parseCoords(value);
  return <input className={bad ? "bad" : ""} aria-invalid={bad} value={value} placeholder={placeholder} onChange={e => onChange(e.target.value)}/>;
}
export function NeedVillage() {
  const { open } = useApp();
  return <div className="hint">Para calcular distâncias preciso das tuas aldeias. <button type="button" className="link" onClick={() => open("villages")}>Adicionar aldeia</button></div>;
}
/** Botão que pede o tempo mostrado no jogo e arranca um temporizador. */
export function TimerButton({ onStart, label }: { onStart: (ms: number) => void; label: string }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState("");
  if (!editing) return <button type="button" className="small" onClick={() => setEditing(true)}>{label}</button>;
  const ms = parseDuration(value);
  return <form className="timer" onSubmit={e => { e.preventDefault(); if (ms) { onStart(ms); setEditing(false); setValue(""); } }}>
    <input autoFocus className={value && !ms ? "bad" : ""} value={value} onChange={e => setValue(e.target.value)} placeholder="h:mm:ss" aria-label="Tempo que falta"
      onKeyDown={e => { if (e.key === "Escape") { e.stopPropagation(); setEditing(false); } }}/>
    <button className="small primary" disabled={!ms}>OK</button>
  </form>;
}
/** Origem para cálculos: a primeira aldeia por omissão. */
export function useOrigin(): [Point | null, string, (id: string) => void] {
  const { state } = useApp();
  const [id, setId] = useState("");
  const village = state.villages.find(v => v.id === id) ?? state.villages[0] ?? null;
  return [village, village?.id ?? "", setId];
}
