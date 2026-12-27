import { useMemo, useState } from "react";
import { ArrowDown, ArrowUp, Check, Copy, Pencil, Plus, Send } from "lucide-react";
import { useApp } from "../ctx";
import { BUILDINGS, RESOURCES, UNIT, UNITS, buildingCost, armyText, armyTotals, balance, coords, distance, extractCoords, maxLevel, samePoint } from "../lib/game";
import type { Army, ResourceId, Resources, UnitId } from "../lib/game";
import { farmTrip, goalEta, lootHistory, stockNow } from "../lib/planning";
import { NO_RESOURCES, RESOURCE_LABEL, uid } from "../lib/store";
import type { FarmTarget } from "../lib/store";
import { duration, parseDuration, when } from "../lib/time";
import { fieldsText } from "../status";
import { ArmyInput, DeleteButton, Empty, Field, NeedVillage, NumberInput, QuickButton, ResourceInputs, Row, Section, TimerButton, UnitSelect, VillageSelect, useOrigin } from "../ui";

const fmt = (n: number) => n.toLocaleString("pt-PT");

export function FarmPanel() {
  const { state, now, add, patch, remove, log, toast, copy } = useApp();
  const [origin, originId, setOrigin] = useOrigin();
  const [text, setText] = useState("");
  const [army, setArmy] = useState<Army>({ light: 5 });
  const [editing, setEditing] = useState<string | null>(null);
  const [onlyFree, setOnlyFree] = useState(false);
  const [sort, setSort] = useState<"near" | "loot">("near");
  const [loot, setLoot] = useState(0);
  const found = useMemo(() => extractCoords(text), [text]);
  const { distanceMode } = state.settings;
  const rows = state.targets
    .map(t => ({ t, d: origin ? distance(origin, t, distanceMode) : 0, away: !!t.returnAt && t.returnAt > now, past: lootHistory(t, state.reports) }))
    .filter(r => !onlyFree || !r.away)
    .sort((a, b) => (sort === "loot" ? (b.past?.mean ?? -1) - (a.past?.mean ?? -1) : 0) || a.d - b.d);

  const send = (t: FarmTarget) => {
    const trip = origin ? farmTrip(origin, t, state) : null;
    const sentAt = Date.now();
    patch("targets", t.id, { lastSent: sentAt, returnAt: trip ? sentAt + trip.go + trip.back : undefined });
    log("farm", `Enviado para ${coords(t)}: ${armyText(t.army)}`);
  };
  return <>
    {!origin && <NeedVillage/>}
    {state.targets.length > 0 && <QuickButton mode="farm"/>}
    <Section title="Juntar alvos">
      <form className="form" onSubmit={e => {
        e.preventDefault();
        const fresh = found.filter(p => ![...state.targets, ...state.villages].some(t => samePoint(t, p)));
        add("targets", ...fresh.map(p => ({ id: uid(), ...p, name: "Aldeia Bárbara", note: "", army })));
        toast(`${fresh.length} alvos adicionados${found.length > fresh.length ? `, ${found.length - fresh.length} já estavam nas tuas listas` : ""}`);
        setText("");
      }}>
        <Field label="Coordenadas (uma ou várias, em qualquer texto)" wide><textarea rows={2} value={text} placeholder="506|512 504|510 …" onChange={e => setText(e.target.value)}/></Field>
        <details className="wide"><summary>Tropas por alvo: {armyText(army)}</summary><ArmyInput army={army} onChange={setArmy}/></details>
        <button className="primary" disabled={!found.length}><Plus size={15}/> Adicionar {found.length || ""}</button>
      </form>
    </Section>
    <div className="bar"><Field label="Sair de"><VillageSelect value={originId} onChange={setOrigin}/></Field>
      <Field label="Ordenar por"><select value={sort} onChange={e => setSort(e.target.value === "loot" ? "loot" : "near")}><option value="near">Mais perto</option><option value="loot">Melhor saque</option></select></Field>
      <label className="check"><input type="checkbox" checked={onlyFree} onChange={e => setOnlyFree(e.target.checked)}/> Só livres</label></div>
    <Section title="Alvos" aside={<small>{rows.length}</small>}>
      {rows.length ? rows.map(({ t, d, away, past }) => {
        const trip = origin ? farmTrip(origin, t, state) : null;
        return <div key={t.id}><Row dot={away ? "amber" : "green"} title={<>{t.name} <span className="mono">{coords(t)}</span></>} sub={<>
          {origin && <>{fieldsText(d)}{trip && ` · ida ${duration(trip.go)}`} · </>}{armyText(t.army)} · leva até {fmt(armyTotals(t.army).load)}{past && ` · saque médio ${fmt(past.mean)} (${past.count}×)`}
          {t.note && <><br/>{t.note}</>}
          {away ? <><br/>Regressam em {duration(t.returnAt! - now)}</> : t.lastSent && <><br/>Último envio {when(t.lastSent, now)}</>}</>}>
          <button className="icon" title="Copiar coordenadas" aria-label="Copiar coordenadas" onClick={() => copy(coords(t), `${coords(t)} copiado`)}><Copy size={15}/></button>
          <button className="icon" title="Editar" aria-label="Editar" onClick={() => { setEditing(editing === t.id ? null : t.id); setLoot(0); }}><Pencil size={15}/></button>
          <button className="icon" title="Marcar como enviado" aria-label="Marcar como enviado" disabled={away} onClick={() => send(t)}><Send size={15}/></button>
          <DeleteButton onClick={() => remove("targets", t.id)}/>
        </Row>
        {editing === t.id && <div className="edit"><div className="form">
          <Field label="Nome"><input value={t.name} maxLength={60} onChange={e => patch("targets", t.id, { name: e.target.value })}/></Field>
          <Field label="Nota"><input value={t.note} maxLength={200} onChange={e => patch("targets", t.id, { note: e.target.value })}/></Field></div>
          <ArmyInput army={t.army} onChange={a => patch("targets", t.id, { army: a })}/>
          <div className="form"><Field label="Saque trazido"><NumberInput value={loot} max={1e9} onChange={setLoot}/></Field>
            <button onClick={() => { add("reports", { id: uid(), at: Date.now(), kind: "farm", where: { x: t.x, y: t.y }, loot, lost: 0, killed: 0, note: "" }); toast("Saque registado no diário"); setLoot(0); }}>Registar saque</button></div></div>}
        </div>;
      }) : <Empty>{state.targets.length ? "Todas as tropas estão fora." : "Cola coordenadas em cima para criar a lista."}</Empty>}
    </Section>
  </>;
}

export function BuilderPanel() {
  const { state, now, prefs, setPrefs, toast, add, patch, remove, update, log } = useApp();
  const [planName, setPlanName] = useState("");
  const [building, setBuilding] = useState(BUILDINGS[0].name);
  const [level, setLevel] = useState(1);
  const [village, setVillage] = useState(state.villages[0]?.id ?? "");
  const [filter, setFilter] = useState("");
  const shown = state.tasks.filter(t => !filter || t.villageId === filter);
  const name = (id: string) => state.villages.find(v => v.id === id)?.name ?? "Sem aldeia";
  const max = maxLevel(building);
  const cost = buildingCost(building, Math.floor(level));
  const pending = shown.filter(t => !t.done);
  const total = pending.reduce((sum, t) => { const c = buildingCost(t.building, t.level); return c ? { wood: sum.wood + c.wood, clay: sum.clay + c.clay, iron: sum.iron + c.iron, seconds: sum.seconds + c.seconds } : sum; }, { ...NO_RESOURCES, seconds: 0 });
  const applyPlan = (id: string) => {
    const plan = prefs.buildPlans.find(p => p.id === id);
    if (!plan) return;
    // Só acrescenta o que ainda não está na fila dessa aldeia.
    const fresh = plan.steps.filter(p => !state.tasks.some(t => t.villageId === village && t.building === p.building && t.level === p.level));
    add("tasks", ...fresh.map(p => ({ id: uid(), ...p, villageId: village, done: false })));
    toast(`${fresh.length} construções adicionadas a ${name(village)}`);
  };
  const move = (id: string, step: -1 | 1) => {
    const other = shown[shown.findIndex(t => t.id === id) + step];
    if (!other) return;
    update(s => {
      const tasks = [...s.tasks];
      const a = tasks.findIndex(t => t.id === id), b = tasks.findIndex(t => t.id === other.id);
      [tasks[a], tasks[b]] = [tasks[b], tasks[a]];
      return { ...s, tasks };
    });
  };
  return <>
    {state.tasks.some(t => !t.done) && <QuickButton mode="builder"/>}
    <Section title="Nova construção"><form className="form" onSubmit={e => {
      e.preventDefault();
      add("tasks", { id: uid(), building, level: Math.floor(level), villageId: village, done: false });
      setLevel(l => Math.min(max, l + 1));
    }}>
      <Field label="Edifício"><select value={building} onChange={e => { setBuilding(e.target.value); setLevel(l => Math.min(l, maxLevel(e.target.value))); }}>{BUILDINGS.map(b => <option key={b.name}>{b.name}</option>)}</select></Field>
      <Field label={`Nível (máx. ${max})`}><NumberInput value={level} min={1} max={max} onChange={setLevel}/></Field>
      <Field label="Aldeia"><VillageSelect value={village} onChange={setVillage} none="Sem aldeia"/></Field>
      <button className="primary"><Plus size={15}/> Adicionar</button>
      {cost && <p className="caption wide">{RESOURCES.map(([id, label]) => `${label} ${fmt(cost[id])}`).join(" · ")} · provisões {fmt(cost.food)} · {duration(cost.seconds * 1000)} base</p>}
    </form></Section>
    <Section title="Planos reutilizáveis"><div className="form">
      <Field label={`Aplicar a: ${name(village)}`}><select value="" disabled={!prefs.buildPlans.length} onChange={e => applyPlan(e.target.value)}><option value="">{prefs.buildPlans.length ? "Escolher plano…" : "Ainda sem planos"}</option>{prefs.buildPlans.map(p => <option key={p.id} value={p.id}>{p.name} ({p.steps.length})</option>)}</select></Field>
      <Field label="Guardar a fila mostrada como"><input value={planName} maxLength={40} placeholder="Aldeia ofensiva" onChange={e => setPlanName(e.target.value)}/></Field>
      <button className="second" disabled={!planName.trim() || !shown.length} onClick={() => { setPrefs({ buildPlans: [...prefs.buildPlans, { id: uid(), name: planName.trim(), steps: shown.filter(t => BUILDINGS.some(b => b.name === t.building)).map(t => ({ building: t.building, level: t.level })) }] }); toast("Plano guardado"); setPlanName(""); }}>Guardar plano</button>
    </div></Section>
    {state.villages.length > 1 && <div className="bar"><Field label="Mostrar"><VillageSelect value={filter} onChange={setFilter} none="Todas as aldeias"/></Field></div>}
    <Section title="Fila" aside={shown.some(t => t.done) && <button className="link" onClick={() => update(s => ({ ...s, tasks: s.tasks.filter(t => !t.done) }))}>Limpar feitas</button>}>
      {shown.length ? shown.map((t, i) => {
        const running = !!t.endsAt && t.endsAt > now;
        return <Row key={t.id} dim={t.done} dot={t.done ? "grey" : running ? "green" : t.endsAt ? "red" : "amber"} title={`${t.building} nível ${t.level}`}
          sub={<>{name(t.villageId)}{!t.done && t.endsAt && (running ? ` · pronto em ${duration(t.endsAt - now)}` : " · terminou, confirma no jogo")}</>}>
          {!t.done && !t.endsAt && <TimerButton label="Começar" onStart={ms => { patch("tasks", t.id, { endsAt: Date.now() + ms }); log("builder", `Começou ${t.building} nível ${t.level}`); }}/>}
          <button className="icon" title="Subir" aria-label="Subir" disabled={i === 0} onClick={() => move(t.id, -1)}><ArrowUp size={15}/></button>
          <button className="icon" title="Descer" aria-label="Descer" disabled={i === shown.length - 1} onClick={() => move(t.id, 1)}><ArrowDown size={15}/></button>
          <button className={`icon ${t.done ? "on" : ""}`} title={t.done ? "Repor na fila" : "Marcar como feita"} aria-label={t.done ? "Repor na fila" : "Marcar como feita"} onClick={() => { patch("tasks", t.id, { done: !t.done, endsAt: undefined }); if (!t.done) log("builder", `Concluído: ${t.building} nível ${t.level}`); }}><Check size={15}/></button>
          <DeleteButton onClick={() => remove("tasks", t.id)}/>
        </Row>;
      }) : <Empty>A fila está vazia.</Empty>}
      {pending.length > 0 && <p className="caption top">Falta pagar: {RESOURCES.map(([id, label]) => `${label} ${fmt(total[id])}`).join(" · ")} · {duration(total.seconds * 1000)} base</p>}
    </Section>
  </>;
}

export function RecruiterPanel() {
  const { state, now, add, patch, remove, log } = useApp();
  const [unit, setUnit] = useState<UnitId>("spear");
  const [goal, setGoal] = useState(100);
  const [village, setVillage] = useState(state.villages[0]?.id ?? "");
  const missing: Army = {};
  for (const r of state.recruits) missing[r.unit] = (missing[r.unit] ?? 0) + Math.max(0, r.goal - r.have);
  const total = armyTotals(missing);
  return <>
    {state.recruits.length > 0 && <QuickButton mode="recruiter"/>}
    <Section title="Novo objetivo"><form className="form" onSubmit={e => { e.preventDefault(); add("recruits", { id: uid(), unit, goal: Math.floor(goal), have: 0, villageId: village }); }}>
      <Field label="Unidade"><UnitSelect value={unit} onChange={setUnit}/></Field>
      <Field label="Quantidade final"><NumberInput value={goal} min={1} onChange={setGoal}/></Field>
      <Field label="Aldeia"><VillageSelect value={village} onChange={setVillage} none="Sem aldeia"/></Field>
      <button className="primary"><Plus size={15}/> Adicionar</button>
    </form></Section>
    <Section title="Objetivos">{state.recruits.length ? state.recruits.map(r => {
      const left = Math.max(0, r.goal - r.have);
      const running = !!r.endsAt && r.endsAt > now;
      return <Row key={r.id} dot={r.endsAt ? (running ? "green" : "red") : left ? "amber" : "green"} title={UNIT[r.unit].name}
        sub={<>{state.villages.find(v => v.id === r.villageId)?.name ?? "Sem aldeia"} · {left ? `faltam ${fmt(left)}` : "cumprido"}{r.endsAt && (running ? ` · prontas em ${duration(r.endsAt - now)}` : " · terminado, atualiza o número")}
          <span className="progress"><i style={{ width: `${r.goal ? Math.min(100, (r.have / r.goal) * 100) : 100}%` }}/></span></>}>
        <NumberInput label="Tenho" value={r.have} onChange={n => patch("recruits", r.id, { have: Math.floor(n), endsAt: running ? r.endsAt : undefined })}/><span className="of">de {fmt(r.goal)}</span>
        {!running && left > 0 && <TimerButton label="Tempo" onStart={ms => { patch("recruits", r.id, { endsAt: Date.now() + ms }); log("recruiter", `A recrutar ${UNIT[r.unit].name}`); }}/>}
        <DeleteButton onClick={() => remove("recruits", r.id)}/>
      </Row>;
    }) : <Empty>Define quantas tropas queres ter e acompanha o que falta.</Empty>}</Section>
    {total.count > 0 && <Section title="Para completar tudo"><div className="stats">
      <div><small>Madeira</small><b>{fmt(total.wood)}</b></div><div><small>Argila</small><b>{fmt(total.clay)}</b></div><div><small>Ferro</small><b>{fmt(total.iron)}</b></div>
      <div><small>Provisões</small><b>{fmt(total.food)}</b></div><div><small>Tempo base</small><b>{duration(total.build * 1000)}</b></div>
    </div><p className="caption">O tempo base não conta com o nível do quartel nem com bónus.</p></Section>}
  </>;
}

export function MarketPanel() {
  const { state, now, add, remove, log } = useApp();
  const [have, setHave] = useState<Resources>({ wood: 0, clay: 0, iron: 0 });
  const [give, setGive] = useState<ResourceId>("wood");
  const [get, setGet] = useState<ResourceId>("iron");
  const [giveAmount, setGiveAmount] = useState(1000);
  const [getAmount, setGetAmount] = useState(1000);
  const [time, setTime] = useState("");
  const plan = balance(have, state.settings.merchantCapacity);
  const ms = parseDuration(time);
  const net = RESOURCES.map(([id, label]) => ({ label, n: state.trades.reduce((s, t) => s + (t.get === id ? t.getAmount : 0) - (t.give === id ? t.giveAmount : 0), 0) }));
  const options = RESOURCES.map(([id, label]) => <option key={id} value={id}>{label}</option>);
  const known = state.villages.filter(v => v.stock);
  return <>
    <Goals/>
    <Section title="Equilibrar recursos" aside={known.length > 0 && <select className="inline" aria-label="Usar recursos de" value="" onChange={e => { const v = known.find(x => x.id === e.target.value); const s = v && stockNow(v, now); if (s) setHave(s); }}><option value="">Usar recursos de…</option>{known.map(v => <option key={v.id} value={v.id}>{v.name}</option>)}</select>}>
      <ResourceInputs value={have} onChange={setHave}/>
      {plan.trades.length ? plan.trades.map(t => <Row key={t.give + t.get} title={`${fmt(t.amount)} de ${RESOURCE_LABEL[t.give]} por ${RESOURCE_LABEL[t.get]}`} sub={`${t.merchants} ${t.merchants === 1 ? "mercador" : "mercadores"} a 1:1`}/>)
        : <Empty>Escreve o que tens para veres que trocas igualam os três.</Empty>}
    </Section>
    <Section title="Registar troca"><form className="form" onSubmit={e => {
      e.preventDefault();
      add("trades", { id: uid(), at: Date.now(), give, giveAmount, get, getAmount, arriveAt: ms ? Date.now() + ms : undefined });
      log("market", `${fmt(giveAmount)} de ${RESOURCE_LABEL[give]} por ${fmt(getAmount)} de ${RESOURCE_LABEL[get]}`);
      setTime("");
    }}>
      <Field label="Dou"><select value={give} onChange={e => setGive(e.target.value as ResourceId)}>{options}</select></Field>
      <Field label="Quantidade"><NumberInput value={giveAmount} max={1e9} onChange={setGiveAmount}/></Field>
      <Field label="Recebo"><select value={get} onChange={e => setGet(e.target.value as ResourceId)}>{options}</select></Field>
      <Field label="Quantidade"><NumberInput value={getAmount} max={1e9} onChange={setGetAmount}/></Field>
      <Field label="Chega em (opcional)"><input className={time && !ms ? "bad" : ""} value={time} placeholder="h:mm:ss" onChange={e => setTime(e.target.value)}/></Field>
      <button className="primary" disabled={give === get || (!!time && !ms)}><Plus size={15}/> Registar</button>
    </form></Section>
    <Section title="Trocas">{state.trades.length ? <>
      <div className="stats">{net.map(n => <div key={n.label}><small>{n.label}</small><b className={n.n < 0 ? "neg" : ""}>{n.n > 0 ? "+" : ""}{fmt(n.n)}</b></div>)}</div>
      {state.trades.map(t => <Row key={t.id} title={`${fmt(t.giveAmount)} ${RESOURCE_LABEL[t.give]} → ${fmt(t.getAmount)} ${RESOURCE_LABEL[t.get]}`} sub={`${when(t.at, now)}${t.arriveAt && t.arriveAt > now ? ` · chega em ${duration(t.arriveAt - now)}` : ""}`}><DeleteButton onClick={() => remove("trades", t.id)}/></Row>)}
    </> : <Empty>Ainda sem trocas.</Empty>}</Section>
  </>;
}

/** Metas: quanto falta e quando chegas lá com a produção atual. */
function Goals() {
  const { state, now, add, remove, open } = useApp();
  const [village, setVillage] = useState(state.villages[0]?.id ?? "");
  const [what, setWhat] = useState("Academia");
  const [amount, setAmount] = useState(1);
  const unit = UNITS.find(u => u.id === what);
  const max = unit ? 1e6 : maxLevel(what);
  const n = Math.min(max, Math.floor(amount));
  const base = unit ?? buildingCost(what, n);
  const by = unit ? n : 1;
  return <Section title="Metas">
    {state.goals.map(g => {
      const v = state.villages.find(x => x.id === g.villageId);
      const eta = v && goalEta(v, g.cost, now);
      return <Row key={g.id} dot={!eta ? "grey" : eta.state === "ready" ? "green" : eta.state === "wait" ? "amber" : "red"} title={g.name} sub={<>{v?.name ?? "Sem aldeia"}{!eta ? <> · <button className="link" onClick={() => open("villages")}>indica os recursos da aldeia</button></> : eta.state === "ready" ? " · já tens recursos" : <>
        {eta.state === "wait" ? ` · ${when(eta.at, now)}` : ` · ${eta.reason}`}<br/>Falta {RESOURCES.filter(([id]) => eta.missing[id] > 0).map(([id]) => `${fmt(eta.missing[id])} ${RESOURCE_LABEL[id]}`).join(", ")}</>}</>}>
        {eta?.state === "wait" && <span className="clock">{duration(eta.at - now)}</span>}<DeleteButton onClick={() => remove("goals", g.id)}/></Row>;
    })}
    <form className="form" onSubmit={e => { e.preventDefault(); if (base) add("goals", { id: uid(), villageId: village, name: unit ? `${fmt(n)} ${unit.name}` : `${what} nível ${n}`, cost: { wood: base.wood * by, clay: base.clay * by, iron: base.iron * by } }); }}>
      <Field label="Quero"><select value={what} onChange={e => { setWhat(e.target.value); setAmount(1); }}><optgroup label="Edifícios">{BUILDINGS.map(b => <option key={b.name}>{b.name}</option>)}</optgroup><optgroup label="Unidades">{UNITS.filter(u => u.wood).map(u => <option key={u.id} value={u.id}>{u.name}</option>)}</optgroup></select></Field>
      <Field label={unit ? "Quantidade" : `Nível (máx. ${max})`}><NumberInput value={n} min={1} max={max} onChange={setAmount}/></Field>
      <Field label="Aldeia"><VillageSelect value={village} onChange={setVillage}/></Field>
      <button className="primary" disabled={!village}><Plus size={15}/> Adicionar meta</button>
    </form></Section>;
}
