import { useEffect, useRef } from "react";
import { X } from "lucide-react";
import { useApp } from "./ctx";
import { armyText, coords } from "./lib/game";
import { COMMAND_LABEL } from "./lib/store";
import { MINUTE, duration, when } from "./lib/time";
import { tick } from "./sound";
import { useNow } from "./useRoot";

/** Contagem grande por cima do jogo, com um toque por segundo nos últimos cinco. */
export function SendMode({ id, onClose }: { id: string; onClose: () => void }) {
  const { state, prefs, patch, log, startSend } = useApp();
  const now = useNow(100);
  const last = useRef<number | null>(null);
  const c = state.commands.find(x => x.id === id && !x.sent);
  const left = c ? c.arriveAt - c.travel - now : 0;
  const seconds = Math.ceil(left / 1000);
  useEffect(() => {
    if (!c || !prefs.sound || last.current === seconds) return;
    last.current = seconds;
    if (seconds >= 0 && seconds <= 5) tick(seconds === 0);
  }, [c, seconds, prefs.sound]);
  useEffect(() => { if (!c) onClose(); }, [c, onClose]);
  if (!c) return null;
  const next = state.commands.filter(x => x.id !== id && !x.sent && !x.player && x.arriveAt > now && x.arriveAt - x.travel - now < 15 * MINUTE).sort((a, b) => a.arriveAt - a.travel - (b.arriveAt - b.travel))[0];
  return <div className={`send ${left <= 0 ? "go" : seconds <= 5 ? "soon" : ""}`} role="timer" aria-label="Modo de envio">
    <button className="icon" aria-label="Fechar modo de envio" title="Fechar" onClick={onClose}><X size={16}/></button>
    <strong>{left > 0 ? duration(seconds * 1000) : "ENVIAR"}</strong>
    <b>{COMMAND_LABEL[c.type]} {coords(c.from)} → {coords(c.to)}</b>
    <small>{armyText(c.army)} · {when(c.arriveAt - c.travel, now)}</small>
    <button className="primary" onClick={() => { patch("commands", c.id, { sent: true }); log("commands", `Enviado: ${COMMAND_LABEL[c.type]} para ${coords(c.to)}`); if (next) { last.current = null; startSend(next.id); } else onClose(); }}>Enviado{next ? ", ver o próximo" : ""}</button>
  </div>;
}
