import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Copy, Undo2, X } from "lucide-react";
import { useApp } from "./ctx";
import { QUICK_LABEL, completeStep, currentStep, quickSteps } from "./lib/quick";
import type { QuickMode as Mode, Step } from "./lib/quick";
import type { State } from "./lib/store";
import { MINUTE, duration, parseDuration, when } from "./lib/time";
import { copyText } from "./clipboard";
import { tick } from "./sound";
import { useNow } from "./useRoot";
import { NumberInput, VillageSelect, useOrigin } from "./ui";

type Done = { /** O passo e o que ele deixou logo a seguir, para não reaparecer nesta sequência. */ keys: string[]; module: Step["module"]; title: string; undo: ((s: State) => State) | null };

/** Um passo de cada vez por cima do jogo. A app prepara e regista; os cliques no jogo são do jogador. */
export function QuickMode({ mode, onClose }: { mode: Mode; onClose: () => void }) {
  const { state, prefs, update, log, toast, open } = useApp();
  const now = useNow(100);
  const second = Math.floor(now / 1000);
  const [origin, originId, setOrigin] = useOrigin();
  const [handled, setHandled] = useState<ReadonlySet<string>>(new Set());
  const [skipped, setSkipped] = useState<ReadonlySet<string>>(new Set());
  const [history, setHistory] = useState<Done[]>([]);
  const [pinned, setPinned] = useState<string | null>(null);
  const [time, setTime] = useState("");
  const [amount, setAmount] = useState(0);
  const changedAt = useRef(0);

  const steps = useMemo(() => quickSteps(state, mode, origin, second * 1000), [state, mode, origin, second]);
  const closed = useMemo(() => new Set([...handled, ...skipped]), [handled, skipped]);
  const step = currentStep(steps, closed, pinned);
  const left = steps.filter(s => !closed.has(s.key)).length;
  const urgent = step && step.kind !== "command" ? steps.find(s => s.kind === "command" && !closed.has(s.key) && s.at! - now <= 2 * MINUTE) : undefined;

  // Passo novo: fixa-o, limpa os campos e copia as coordenadas.
  const key = step?.key ?? null;
  const latest = useRef(step);
  latest.current = step;
  useEffect(() => {
    changedAt.current = Date.now();
    setPinned(key);
    setTime("");
    setAmount(latest.current?.amount ?? 0);
    if (latest.current?.copy) void copyText(latest.current.copy);
  }, [key]);

  const ms = parseDuration(time);
  const timed = step?.kind === "build" || step?.kind === "recruit";
  const badTime = timed && time.trim() !== "" && !ms;

  const finish = () => {
    // Um toque duplo no atalho não pode confirmar também o passo seguinte.
    if (!step || badTime || Date.now() - changedAt.current < 400) return;
    const result = completeStep(state, step, { ms: timed ? ms : null, amount, origin }, Date.now());
    if (!result) { toast("Esse passo já não existe"); return; }
    changedAt.current = Date.now();
    const stepLog = result.log;
    update(s => completeStep(s, step, { ms: timed ? ms : null, amount, origin }, Date.now())?.state ?? s);
    if (stepLog) log(step.module, stepLog);
    const keys = [step.key, ...quickSteps(result.state, mode, origin, Date.now()).filter(s => s.id === step.id && s.kind === step.kind).map(s => s.key)];
    setHandled(h => new Set([...h, ...keys]));
    setHistory(h => [...h, { keys, module: step.module, title: step.title, undo: stepLog ? result.undo : null }]);
  };
  const skip = () => {
    if (!step || Date.now() - changedAt.current < 400) return;
    changedAt.current = Date.now();
    setSkipped(s => new Set(s).add(step.key));
  };
  const undo = () => {
    const last = history[history.length - 1];
    if (!last) return;
    if (last.undo) { update(last.undo); log(last.module, `Modo rápido, anulado: ${last.title}`); }
    setHandled(h => { const n = new Set(h); for (const k of last.keys) n.delete(k); return n; });
    setPinned(last.keys[0]);
    setHistory(h => h.slice(0, -1));
  };

  // Os atalhos chegam do processo principal, por isso funcionam com o foco dentro do jogo.
  const actions = useRef({ finish, skip });
  actions.current = { finish, skip };
  useEffect(() => {
    window.tw2?.setQuick(true);
    const stop = window.tw2?.onQuick(a => { if (a === "done") actions.current.finish(); else if (a === "skip") actions.current.skip(); });
    return () => { window.tw2?.setQuick(false); stop?.(); };
  }, []);

  const seconds = step?.at === undefined ? null : Math.ceil((step.at - now) / 1000);
  useEffect(() => { if (prefs.sound && seconds !== null && seconds >= 0 && seconds <= 5) tick(seconds === 0); }, [key, seconds, prefs.sound]);

  const copyAgain = useCallback(() => { const c = latest.current?.copy; if (c) void copyText(c).then(ok => toast(ok ? `${c} copiado` : "Não consegui copiar")); }, [toast]);

  return <section className={`quick ${seconds !== null && seconds <= 5 ? (seconds <= 0 ? "go" : "soon") : ""}`} aria-label={QUICK_LABEL[mode]}>
    <header><b>{QUICK_LABEL[mode]}</b><small>{history.length} {history.length === 1 ? "feito" : "feitos"} · {left} por fazer</small>
      <button className="icon" title="Anular o último" aria-label="Anular o último passo" disabled={!history.length} onClick={undo}><Undo2 size={15}/></button>
      <button className="icon" title="Fechar" aria-label="Fechar modo rápido" onClick={onClose}><X size={16}/></button></header>
    {urgent && <button className="quick-urgent" onClick={() => setPinned(urgent.key)}>{urgent.at! > now ? `Envio em ${duration(urgent.at! - now)}` : "Envio agora"}: {urgent.title}. Mudar para este</button>}
    {step ? <>
      <div className="quick-step"><div><strong>{step.title}</strong><small>{step.detail}{step.at !== undefined && ` · enviar ${when(step.at, now)}`}</small></div>
        {seconds !== null && <span className="quick-clock">{seconds > 0 ? duration(seconds * 1000) : "ENVIAR"}</span>}</div>
      {(step.copy || step.amount !== undefined || timed) && <div className="quick-fields">
        {step.copy && <button className="small" title="Copiar outra vez" onClick={copyAgain}><Copy size={13}/> {step.copy} copiado</button>}
        {step.kind === "farm" && state.villages.length > 1 && <label>Sair de <VillageSelect value={originId} onChange={setOrigin}/></label>}
        {step.amount !== undefined && <label>Quantidade <NumberInput label="Quantidade" value={amount} min={0} max={step.amount} onChange={setAmount}/></label>}
        {timed && <label>Tempo no jogo <input className={badTime ? "bad" : ""} aria-label="Tempo no jogo" value={time} placeholder="h:mm:ss, opcional" onChange={e => setTime(e.target.value)} onKeyDown={e => { if (e.key === "Enter" && !e.ctrlKey) finish(); }}/></label>}
      </div>}
      <footer><button className="primary" disabled={badTime} onClick={finish}>{step.action} <kbd>Ctrl+Enter</kbd></button><button onClick={skip}>Saltar <kbd>Ctrl+Espaço</kbd></button>
        {(step.kind === "defense" || step.kind === "ack") && <button onClick={() => open(step.module)}>Abrir painel</button>}</footer>
    </> : <div className="quick-step"><div><strong>{history.length || skipped.size ? "Tudo visto" : "Nada pendente"}</strong><small>{skipped.size ? `${skipped.size} ${skipped.size === 1 ? "passo saltado" : "passos saltados"}.` : "Quando houver algo novo, aparece aqui."}</small></div>
      {skipped.size > 0 && <button className="small" onClick={() => setSkipped(new Set())}>Ver os saltados</button>}</div>}
  </section>;
}
