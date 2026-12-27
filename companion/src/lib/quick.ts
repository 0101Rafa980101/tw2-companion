// Modo rápido: põe o que está pendente em sequência. Só prepara e regista; quem age no jogo é sempre o jogador.
import { UNIT, armyText, coords, distance } from "./game";
import type { Point } from "./game";
import { activeIncomings, goalEta, farmTrip } from "./planning";
import { COMMAND_LABEL, RESOURCE_LABEL, storageFull } from "./store";
import type { ListKey, ModuleId, State } from "./store";
import { HOUR, MINUTE } from "./time";

export type QuickMode = "all" | "farm" | "commands" | "builder" | "recruiter";
export const QUICK_MODES: readonly QuickMode[] = ["all", "farm", "commands", "builder", "recruiter"];
export const QUICK_LABEL: Record<QuickMode, string> = { all: "Ronda", farm: "Farm em série", commands: "Ataques em série", builder: "Construção em série", recruiter: "Recrutamento em série" };

export type Step = {
  /** Muda quando o assunto muda, para um alvo que regressa voltar a aparecer. */
  key: string; id: string; module: ModuleId;
  kind: "farm" | "command" | "defense" | "build" | "built" | "recruit" | "recruited" | "ack";
  title: string; detail: string; action: string;
  /** Coordenadas a copiar para o jogo. */
  copy?: string;
  /** Hora de envio. */
  at?: number;
  /** Quantidade proposta no recrutamento. */
  amount?: number;
};

const LIST: Partial<Record<Step["kind"], ListKey>> = { farm: "targets", command: "commands", defense: "incomings", build: "tasks", built: "tasks", recruit: "recruits", recruited: "recruits" };

export function quickSteps(state: State, mode: QuickMode, origin: Point | null, now: number): Step[] {
  const all = mode === "all";
  const village = (id: string) => { const v = state.villages.find(x => x.id === id); return v ? `${v.name} (${coords(v)})` : "Sem aldeia"; };
  const steps: Step[] = [];

  if (all || mode === "commands") steps.push(...state.commands
    // Na ronda só entram os que saem em breve; os outros prendiam a sequência.
    .filter(c => !c.sent && !c.player && c.arriveAt > now && (!all || c.arriveAt - c.travel - now <= 15 * MINUTE))
    .sort((a, b) => a.arriveAt - a.travel - (b.arriveAt - b.travel))
    .map((c): Step => ({ key: `c:${c.id}`, id: c.id, module: "commands", kind: "command", title: `${COMMAND_LABEL[c.type]} para ${coords(c.to)}`, detail: `De ${coords(c.from)} · ${armyText(c.army)}`, action: "Enviado", copy: coords(c.to), at: c.arriveAt - c.travel })));

  if (all) steps.push(...activeIncomings(state, now).filter(i => i.checks.some(x => !x))
    .map((i): Step => ({ key: `i:${i.id}`, id: i.id, module: "defense", kind: "defense", title: `Preparar defesa de ${coords(i.to)}`, detail: `${i.checks.filter(x => !x).length} passos da lista por fazer`, action: "Defesa pronta" })));

  if (all || mode === "builder") {
    const open = state.tasks.filter(t => !t.done);
    const busy = new Set(open.filter(t => t.endsAt).map(t => t.villageId));
    for (const t of open) if (t.endsAt && t.endsAt <= now) steps.push({ key: `bd:${t.id}`, id: t.id, module: "builder", kind: "built", title: `Confirmar ${t.building} nível ${t.level}`, detail: village(t.villageId), action: "Está feita" });
    for (const t of open) if (!t.endsAt && !busy.has(t.villageId)) {
      busy.add(t.villageId);
      steps.push({ key: `b:${t.id}`, id: t.id, module: "builder", kind: "build", title: `Construir ${t.building} nível ${t.level}`, detail: village(t.villageId), action: "Na fila do jogo" });
    }
  }

  if (all) {
    for (const v of state.villages) {
      const next = storageFull(v).sort((a, b) => a.at - b.at)[0];
      if (next && next.at - now < HOUR) steps.push({ key: `s:${v.id}:${next.id}`, id: v.id, module: "market", kind: "ack", title: `Gastar ${RESOURCE_LABEL[next.id]} em ${v.name}`, detail: next.at <= now ? "Armazém cheio" : "Armazém quase cheio", action: "Visto" });
    }
    for (const g of state.goals) {
      const v = state.villages.find(x => x.id === g.villageId);
      if (v && goalEta(v, g.cost, now)?.state === "ready") steps.push({ key: `g:${g.id}`, id: g.id, module: "market", kind: "ack", title: `Já tens recursos para ${g.name}`, detail: village(v.id), action: "Visto" });
    }
  }

  if (all || mode === "farm") steps.push(...state.targets.filter(t => !t.returnAt || t.returnAt <= now)
    .map(t => ({ t, d: origin ? distance(origin, t, state.settings.distanceMode) : 0 })).sort((a, b) => a.d - b.d)
    .map(({ t }): Step => ({ key: `f:${t.id}:${t.lastSent ?? 0}`, id: t.id, module: "farm", kind: "farm", title: `${t.name} ${coords(t)}`, detail: armyText(t.army), action: "Enviado", copy: coords(t) })));

  if (all || mode === "recruiter") for (const r of state.recruits) {
    const left = Math.max(0, r.goal - r.have);
    if (!left) continue;
    if (!r.endsAt) steps.push({ key: `r:${r.id}:${r.have}`, id: r.id, module: "recruiter", kind: "recruit", title: `Recrutar ${UNIT[r.unit].name}`, detail: `${village(r.villageId)} · faltam ${left.toLocaleString("pt-PT")}`, action: "Na fila do jogo", amount: left });
    else if (r.endsAt <= now) steps.push({ key: `rd:${r.id}:${r.endsAt}`, id: r.id, module: "recruiter", kind: "recruited", title: `Recrutamento terminado: ${UNIT[r.unit].name}`, detail: `${village(r.villageId)} · quantas ficaram prontas?`, action: "Somar", amount: left });
  }
  return steps;
}

/** O passo em curso fica fixo enquanto existir, mesmo que apareça outro mais urgente: nunca muda debaixo dos dedos. */
export const currentStep = (steps: Step[], handled: ReadonlySet<string>, pinned: string | null): Step | null => {
  const open = steps.filter(s => !handled.has(s.key));
  return open.find(s => s.key === pinned) ?? open[0] ?? null;
};

export type StepInput = { ms: number | null; amount: number; origin: Point | null };
export type StepResult = { state: State; log: string; /** Repõe só o elemento alterado. */ undo: (s: State) => State };

/** Regista que o jogador fez o passo no jogo. */
export function completeStep(state: State, step: Step, input: StepInput, now: number): StepResult | null {
  const key = LIST[step.kind];
  if (!key) return { state, log: "", undo: s => s };
  const before = (state[key] as { id: string }[]).find(x => x.id === step.id);
  if (!before) return null;
  let change: object;
  switch (step.kind) {
    case "command": change = { sent: true }; break;
    case "defense": change = { checks: state.incomings.find(i => i.id === step.id)!.checks.map(() => true) }; break;
    case "farm": {
      const t = state.targets.find(x => x.id === step.id)!;
      const trip = input.origin ? farmTrip(input.origin, t, state) : null;
      change = { lastSent: now, returnAt: trip ? now + trip.go + trip.back : undefined };
      break;
    }
    // Com tempo, a app avisa quando acabar. Sem tempo, dá-a como tratada e segue para a próxima dessa aldeia.
    case "build": change = input.ms ? { endsAt: now + input.ms } : { done: true }; break;
    case "built": change = { done: true, endsAt: undefined }; break;
    default: {
      const r = state.recruits.find(x => x.id === step.id)!;
      const have = Math.min(r.goal, r.have + Math.max(0, Math.floor(input.amount)));
      change = step.kind === "recruit" && input.ms ? { endsAt: now + input.ms } : { have, endsAt: undefined };
    }
  }
  const replace = (s: State, item: object): State => ({ ...s, [key]: (s[key] as { id: string }[]).map(x => (x.id === step.id ? item : x)) });
  return { state: replace(state, { ...before, ...change }), log: `Modo rápido: ${step.title}, ${step.action.toLowerCase()}`, undo: s => replace(s, before) };
}
