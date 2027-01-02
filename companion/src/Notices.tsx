import { BellRing, Box, Castle, Crown, Download, Flag, Hammer, Info, Moon, OctagonPause, Sun, Swords, Target, Timer, TrendingUp, Trash2, Unplug } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { duration } from "./lib/time";

const LOOK: Record<string, [LucideIcon, string]> = {
  attack: [Swords, "amber"], session: [Unplug, "red"], stopped: [OctagonPause, "red"], commander: [Timer, "red"], full: [Box, "amber"], soon: [Box, "gold"], idle: [Hammer, "gold"],
  goal: [Flag, "amber"], target: [Target, "gold"], nobles: [Crown, "gold"], summary: [Moon, "green"], weekly: [TrendingUp, "green"], update: [Download, "green"], info: [Info, "grey"]
};
const day = (at: number) => {
  const d = new Date(at), today = new Date(), yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  return d.toDateString() === today.toDateString() ? "Hoje" : d.toDateString() === yesterday.toDateString() ? "Ontem" : d.toLocaleDateString("pt-PT", { weekday: "long", day: "numeric", month: "long" });
};

/** Muda de segundo a segundo, sem redesenhar o resto da janela. */
export function Countdown({ to }: { to: number }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, []);
  return <span className="count">{duration(Math.max(0, to - now))}</span>;
}

function World({ w }: { w: WorldStatus }) {
  return <div className="world">
    <Castle size={18}/>
    <div className="row-text"><b>{w.world}</b><small>{w.offline ? "Sem ligação ao jogo" : w.running.length ? w.running.join(", ") : "Nada ligado"}</small></div>
    {w.attacks > 0 ? <span className={`pill ${w.nobles ? "red" : "amber"}`}><Swords size={13}/>{w.attacks} · <Countdown to={w.arrive}/></span> : <span className="pill green">Calmo</span>}
  </div>;
}

export function NoticesPanel({ notices, worlds, onStop }: { notices: Notice[]; worlds: WorldStatus[]; onStop: () => void }) {
  const [kind, setKind] = useState("all");
  const shown = notices.filter(n => kind === "all" || (kind === "attack") === (n.kind === "attack"));
  const days = [...new Set(shown.map(n => day(n.at)))];
  return <>
    <h3 className="label">Agora</h3>
    {worlds.length ? <div className="box">{worlds.map(w => <World key={w.id} w={w}/>)}
      {worlds.some(w => w.running.length) && <div className="pad"><button className="stop" onClick={onStop}>Parar tudo</button></div>}</div>
      : <p className="caption">Nenhum mundo aberto.</p>}
    <div className="list-head"><div className="segments" role="group" aria-label="Que avisos mostrar">{[["all", "Todos"], ["attack", "Ataques"], ["other", "Outros"]].map(([id, name]) => <button key={id} aria-pressed={kind === id} onClick={() => setKind(id)}>{name}</button>)}</div>
      {notices.length > 0 && <button className="small ghost" onClick={() => { if (confirm("Limpar todos os avisos?")) window.tw2?.clearNotices(); }}><Trash2 size={13}/> Limpar</button>}</div>
    {!shown.length && <div className="empty"><BellRing size={30}/><b>Sem avisos</b><span>Ataques, armazéns cheios e resumos ficam guardados aqui.</span></div>}
    {days.map(d => <section key={d}><h3 className="label">{d}</h3><div className="box">{shown.filter(n => day(n.at) === d).map(n => {
      const [Icon, tone] = LOOK[n.kind] ?? LOOK.info;
      return <article key={n.id} className="notice"><span className={`badge ${n.noble ? "red" : tone}`}>{n.noble ? <Crown size={17}/> : n.kind === "summary" && new Date(n.at).getHours() < 18 ? <Sun size={17}/> : <Icon size={17}/>}</span>
        <div className="row-text"><b>{n.title}</b><small>{n.body}</small></div>
        <time dateTime={new Date(n.at).toISOString()}>{new Date(n.at).toLocaleTimeString("pt-PT", { hour: "2-digit", minute: "2-digit" })}<br/>{n.world}</time></article>;
    })}</div></section>)}
  </>;
}
