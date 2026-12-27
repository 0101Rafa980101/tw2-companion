import { useState } from "react";
import { Check, Copy, Plus, Swords, Timer } from "lucide-react";
import { useApp } from "../ctx";
import { armyText, barbarianMs, coords, distance, parseCoords, slowest, travelMs } from "../lib/game";
import type { Army } from "../lib/game";
import { CHECKLIST, COMMAND_LABEL, uid } from "../lib/store";
import type { Command, CommandType, Incoming } from "../lib/store";
import { activeIncomings, fakeHint, incomingUnits, lanes, playerAt, supportRequest, supporters } from "../lib/planning";
import { HOUR, duration, fromInput, parseDuration, toInput, when } from "../lib/time";
import { fieldsText } from "../status";
import { ArmyInput, CoordInput, DeleteButton, Empty, Field, NeedVillage, Row, Section, VillageSelect, QuickButton } from "../ui";

export function CommandsPanel() {
  const { state, now, add, patch, remove, log, toast, copy, draft, startSend } = useApp();
  const [type, setType] = useState<CommandType>(draft?.type ?? "attack");
  const [village, setVillage] = useState(() => state.villages.find(v => draft?.from && coords(v) === coords(draft.from))?.id ?? state.villages[0]?.id ?? "");
  const [target, setTarget] = useState(draft?.to ? coords(draft.to) : "");
  const [army, setArmy] = useState<Army>(draft?.army ?? {});
  const [mode, setMode] = useState<"arrive" | "launch">("arrive");
  const [at, setAt] = useState(() => toInput(draft?.arriveAt ?? Date.now() + 8 * HOUR));
  const [note, setNote] = useState("");
  const [barbarian, setBarbarian] = useState(false);
  const from = state.villages.find(v => v.id === village);
  const to = parseCoords(target);
  const slow = slowest(army);
  const time = fromInput(at);
  const fields = from && to ? distance(from, to, state.settings.distanceMode) : null;
  const faster = barbarian && type !== "support";
  const travel = fields === null || !slow ? null : faster ? barbarianMs(fields, army, state.settings) : travelMs(fields, slow.speed, state.settings);
  const launch = travel !== null && time !== null ? (mode === "arrive" ? time - travel : time) : null;
  const late = launch !== null && launch <= now;
  const list = [...state.commands].sort((a, b) => Number(a.sent) - Number(b.sent) || (a.arriveAt - a.travel) - (b.arriveAt - b.travel));
  const summary = (c: Command) => `${COMMAND_LABEL[c.type]} ${coords(c.from)} → ${coords(c.to)} | envio ${when(c.arriveAt - c.travel, now)} | chegada ${when(c.arriveAt, now)} | ${armyText(c.army)}`;
  return <>
    {!state.villages.length && <NeedVillage/>}
    {state.commands.some(c => !c.sent && !c.player && c.arriveAt > now) && <QuickButton mode="commands"/>}
    <Section title="Planear comando"><form className="form" onSubmit={e => {
      e.preventDefault();
      if (!from || !to || travel === null || launch === null) return;
      add("commands", { id: uid(), type, from: { x: from.x, y: from.y }, to, army, travel, arriveAt: launch + travel, note: note.trim(), sent: false, player: "" });
      setNote("");
      toast("Comando na fila");
    }}>
      <Field label="Tipo"><select value={type} onChange={e => setType(e.target.value as CommandType)}>{Object.entries(COMMAND_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
      <Field label="Sair de"><VillageSelect value={village} onChange={setVillage}/></Field>
      <Field label="Destino"><CoordInput value={target} onChange={setTarget}/></Field>
      <Field label="Hora indicada"><select value={mode} onChange={e => setMode(e.target.value === "launch" ? "launch" : "arrive")}><option value="arrive">É a de chegada</option><option value="launch">É a de envio</option></select></Field>
      <Field label="Data e hora" wide><input type="datetime-local" step={1} value={at} onChange={e => setAt(e.target.value)}/></Field>
      {type !== "support" && <label className="check wide"><input type="checkbox" checked={barbarian} onChange={e => setBarbarian(e.target.checked)}/> O destino é uma aldeia bárbara (ataque mais rápido)</label>}
      <div className="wide"><ArmyInput army={army} onChange={setArmy}/></div>
      <Field label="Nota" wide><input value={note} maxLength={200} onChange={e => setNote(e.target.value)}/></Field>
      <div className={`result wide ${late ? "late" : ""}`}>{launch !== null && travel !== null
        ? <><b>{late ? "Já não chega a tempo" : `Enviar ${when(launch, now)}`}</b><small>Viagem {duration(travel)}{faster ? " até à aldeia bárbara" : ` à velocidade de ${slow!.name}`} · chega {when(launch + travel, now)}</small></>
        : <small>Escolhe origem, destino e tropas para veres a hora de envio.</small>}</div>
      <button className="primary" disabled={launch === null || late}><Plus size={15}/> Pôr na fila</button>
    </form></Section>
    <Section title="Fila de comandos" aside={<small>Horas deste computador</small>}>{list.length ? list.map(c => {
      const leave = c.arriveAt - c.travel;
      const missed = !c.sent && c.arriveAt <= now;
      return <Row key={c.id} dim={c.sent || missed} dot={c.sent || missed || c.player ? "grey" : leave <= now ? "red" : "green"} title={<>{c.player && `${c.player}: `}{COMMAND_LABEL[c.type]} <span className="mono">{coords(c.from)} → {coords(c.to)}</span></>}
        sub={<>{c.sent ? (c.arriveAt > now ? `Chega em ${duration(c.arriveAt - now)}` : `Chegou ${when(c.arriveAt, now)}`) : missed ? "Não foi enviado" : leave > now ? `Enviar ${when(leave, now)}` : `Enviar já (atraso ${duration(now - leave)})`}
          <br/>{armyText(c.army)}{c.note && ` · ${c.note}`}</>}>
        {!c.sent && !c.player && c.arriveAt > now && <button className="icon" title="Modo de envio: contagem grande no ecrã" aria-label="Modo de envio" onClick={() => startSend(c.id)}><Timer size={15}/></button>}
        {!c.sent && leave > now && <span className="clock">{duration(leave - now)}</span>}
        <button className="icon" title="Copiar resumo" aria-label="Copiar resumo" onClick={() => copy(summary(c), "Resumo copiado")}><Copy size={15}/></button>
        {!missed && <button className={`icon ${c.sent ? "on" : ""}`} title={c.sent ? "Marcar como por enviar" : "Marcar como enviado"} aria-label={c.sent ? "Marcar como por enviar" : "Marcar como enviado"} onClick={() => { patch("commands", c.id, { sent: !c.sent }); if (!c.sent) log("commands", `Enviado: ${COMMAND_LABEL[c.type]} para ${coords(c.to)}`); }}><Check size={15}/></button>}
        <DeleteButton onClick={() => remove("commands", c.id)}/>
      </Row>;
    }) : <Empty>Nada planeado.</Empty>}</Section>
  </>;
}

export function DefensePanel() {
  const { state, now, add, patch, log, update } = useApp();
  const [village, setVillage] = useState(state.villages[0]?.id ?? "");
  const [from, setFrom] = useState("");
  const [left, setLeft] = useState("");
  const [note, setNote] = useState("");
  const target = state.villages.find(v => v.id === village);
  const ms = parseDuration(left);
  const origin = parseCoords(from);
  const badOrigin = from.trim() !== "" && !origin;
  const active = activeIncomings(state, now);
  const list = [...state.incomings].sort((a, b) => Number(a.resolved) - Number(b.resolved) || a.arriveAt - b.arriveAt);
  return <>
    {!state.villages.length && <NeedVillage/>}
    <Section title="Registar ataque a chegar"><form className="form" onSubmit={e => {
      e.preventDefault();
      if (!target || !ms || badOrigin) return;
      const seenAt = Date.now();
      add("incomings", { id: uid(), to: { x: target.x, y: target.y }, from: origin, seenAt, arriveAt: seenAt + ms, note: note.trim(), checks: CHECKLIST.map(() => false), resolved: false });
      log("defense", `Ataque registado a ${coords(target)}`);
      setFrom(""); setLeft(""); setNote("");
    }}>
      <Field label="Aldeia atacada"><VillageSelect value={village} onChange={setVillage}/></Field>
      <Field label="Chega em"><input className={left && !ms ? "bad" : ""} value={left} placeholder="h:mm:ss" onChange={e => setLeft(e.target.value)}/></Field>
      <Field label="Origem"><CoordInput value={from} onChange={setFrom}/></Field>
      <Field label="Nota"><input value={note} maxLength={200} placeholder="Jogador, tribo…" onChange={e => setNote(e.target.value)}/></Field>
      <button className="primary" disabled={!target || !ms || badOrigin}><Plus size={15}/> Registar</button>
    </form></Section>
    {active.length > 0 && <Timeline list={active}/>}
    <Section title="Ataques">{list.length ? list.map(i => <IncomingRow key={i.id} i={i} onPatch={c => patch("incomings", i.id, c)}/>) : <Empty>Nenhum ataque registado.</Empty>}</Section>
    <Section title="Notas de defesa"><textarea className="notes" rows={6} value={state.notes} maxLength={100000} placeholder="Acordos, horários, quem pode apoiar…" onChange={e => { const notes = e.target.value; update(s => ({ ...s, notes })); }}/></Section>
  </>;
}

function IncomingRow({ i, onPatch }: { i: Incoming; onPatch: (c: Partial<Incoming>) => void }) {
  const { state, now, remove, planCommand } = useApp();
  const [help, setHelp] = useState(false);
  const over = i.arriveAt <= now;
  const units = incomingUnits(i, state.settings);
  const player = playerAt(state.players, i.from);
  const suspicious = over || i.resolved ? 0 : fakeHint(i, activeIncomings(state, now));
  const helpers = help ? supporters(i, state.villages, state.settings, now) : [];
  const best = units[0];
  return <div><Row dim={i.resolved || over} dot={i.resolved || over ? "grey" : "red"} title={<>Ataque a <span className="mono">{coords(i.to)}</span></>} sub={<>
    {i.from ? `De ${coords(i.from)}, ${fieldsText(distance(i.from, i.to, state.settings.distanceMode))}` : "Origem desconhecida"}{player && ` · ${player.name}${player.tribe ? ` [${player.tribe}]` : ""}`}{i.note && ` · ${i.note}`}
    <br/>{over ? "Chegou" : "Chega"} {when(i.arriveAt, now)}
    {i.from && <><br/>{best ? `Unidade mais lenta provável: ${units.filter(u => u.ms === best.ms).map(u => u.unit.name).join(" ou ")}${units.some(u => u.unit.id === "noble") ? " (pode trazer nobre)" : ""}` : "O tempo não bate com nenhuma unidade: verifica a origem e a velocidade do mundo"}</>}
      {suspicious > 0 && <><br/><span className="warn">Pode haver fakes: a mesma origem ataca {suspicious} aldeias quase ao mesmo tempo. É só um indício, confirma sempre.</span></>}</>}>
    {!over && <span className="clock">{duration(i.arriveAt - now)}</span>}
    {i.from && best && <button className="icon" title="Planear contra-ataque para quando as tropas voltarem a casa" aria-label="Planear contra-ataque" onClick={() => planCommand({ type: "attack", from: i.to, to: i.from!, arriveAt: i.arriveAt + best.ms + 1000 })}><Swords size={15}/></button>}
    <button className={`icon ${i.resolved ? "on" : ""}`} title={i.resolved ? "Reabrir" : "Marcar como resolvido"} aria-label={i.resolved ? "Reabrir" : "Marcar como resolvido"} onClick={() => onPatch({ resolved: !i.resolved })}><Check size={15}/></button>
    <DeleteButton onClick={() => remove("incomings", i.id)}/>
  </Row>
  {!i.resolved && !over && <div className="support"><button className="link" aria-expanded={help} onClick={() => setHelp(!help)}>{help ? "Esconder apoio possível" : "Quem chega a tempo de apoiar?"}</button>
      {help && (helpers.length ? helpers.slice(0, 8).map(h => <div className="support-row" key={h.village.id}><span><b>{h.village.name}</b><small>{h.units.map(u => `${u.unit.name}: sair até ${when(u.leaveBy, now)}`).join(" · ")}</small></span>
        <button className="small" onClick={() => planCommand({ type: "support", from: h.village, to: i.to, arriveAt: i.arriveAt - 1000 })}>Planear</button></div>) : <small className="muted">Nenhuma das tuas outras aldeias chega a tempo.</small>)}</div>}
    {!i.resolved && !over && <div className="checks">{CHECKLIST.map((text, n) => <label className="check" key={text}><input type="checkbox" checked={i.checks[n]} onChange={e => onPatch({ checks: i.checks.map((c, k) => (k === n ? e.target.checked : c)) })}/> {text}</label>)}</div>}
  </div>;
}

/** Todos os ataques numa escala de tempo, uma linha por aldeia, com pedido de apoio pronto a colar. */
function Timeline({ list }: { list: Incoming[] }) {
  const { state, now, copy } = useApp();
  const [needs, setNeeds] = useState("");
  const span = Math.max(HOUR, list[list.length - 1].arriveAt - now) * 1.04;
  const at = (t: number) => `${Math.min(100, Math.max(0, ((t - now) / span) * 100))}%`;
  return <Section title="Linha do tempo"><div className="timeline">
    <div className="lane-axis"><span>agora</span><span>{when(now + span / 2, now)}</span><span>{when(now + span, now)}</span></div>
    {lanes(list).map(l => {
      const to = l.items[0].to;
      const village = state.villages.find(v => coords(v) === l.key);
      const widest = [...l.gaps].sort((a, b) => b.to - b.from - (a.to - a.from))[0];
      return <div className="lane" key={l.key}>
        <div className="lane-head"><b>{village?.name ?? "Aldeia"} <span className="mono">{l.key}</span></b><small>{l.items.length} {l.items.length === 1 ? "ataque" : "ataques"}{l.train && <span className="warn"> · comboio, pode trazer nobres</span>}</small>
          <button className="small" onClick={() => copy(supportRequest(village ?? to, l.items, needs, now), "Pedido copiado, cola no chat da tribo")}><Copy size={13}/> Pedir apoio</button></div>
        <div className="lane-track">{l.items.map(i => <i key={i.id} style={{ left: at(i.arriveAt) }} title={`${when(i.arriveAt, now)}${i.from ? ` de ${coords(i.from)}` : ""}`}/>)}</div>
        {widest && widest.to - widest.from > 1000 && <small className="muted">Maior intervalo para encaixar apoio: {when(widest.from, now)} a {when(widest.to, now)} ({duration(widest.to - widest.from)})</small>}
      </div>;
    })}
    <Field label="Tropas a pedir (entra no texto copiado)"><input value={needs} maxLength={200} placeholder="500 lanceiros, 200 cavalaria pesada" onChange={e => setNeeds(e.target.value)}/></Field>
  </div></Section>;
}
