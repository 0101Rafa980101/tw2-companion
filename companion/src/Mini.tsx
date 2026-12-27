import { X } from "lucide-react";
import { upcomingEvents } from "./lib/store";
import { duration } from "./lib/time";
import { useNow, useRoot } from "./useRoot";

/** Janela pequena, sempre por cima, com o próximo acontecimento de qualquer mundo. */
export function Mini() {
  const [root] = useRoot(false);
  const now = useNow();
  const next = root.worlds.flatMap(w => upcomingEvents(w.state, now).slice(0, 1).map(e => ({ ...e, world: w.name }))).sort((a, b) => a.at - b.at)[0];
  return <div className={`mini ${next?.module === "defense" ? "alert" : ""}`}>
    <button className="mini-body" title="Abrir na janela principal" onClick={() => window.tw2?.showMain(next?.module ?? "overview")}>
      <b>{next ? duration(next.at - now) : "--:--:--"}</b>
      <span>{next?.title ?? "Nada agendado"}</span>
      <small>{next ? `${next.detail}${root.worlds.length > 1 ? ` · ${next.world}` : ""}` : "Os próximos avisos aparecem aqui"}</small>
    </button>
    <button className="icon" aria-label="Fechar" title="Fechar" onClick={() => window.close()}><X size={14}/></button>
  </div>;
}
