// Que avisos aparecem no Windows e no Discord. Escolhe-se em Definições > Avisos. Na central ficam sempre todos.
export const KINDS = ["session", "stopped", "commander", "full", "soon", "idle", "goal", "target", "nobles", "summary", "weekly"] as const;
export type Kind = (typeof KINDS)[number];
export type NoticeKind = Kind | "attack" | "update" | "info";
export type Discord = { attacks: "all" | "nobles" | "none"; mention: boolean } & Record<Kind, boolean>;
export type Quiet = { on: boolean; from: number; to: number };
export type Warnings = { discord: Discord; pc: Record<Kind, boolean>; quiet: Quiet; nobleAlarm: boolean };

const flags = (on: readonly Kind[]) => Object.fromEntries(KINDS.map(k => [k, on.includes(k)])) as Record<Kind, boolean>;
export const DISCORD: Discord = { attacks: "all", mention: false, ...flags(["session", "stopped", "commander", "summary", "weekly"]) };
export const WARNINGS: Warnings = { discord: DISCORD, pc: { ...flags(KINDS), soon: false }, quiet: { on: false, from: 23, to: 8 }, nobleAlarm: true };

const obj = (v: unknown) => (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
const readFlags = (r: Record<string, unknown>, d: Record<Kind, boolean>) => Object.fromEntries(KINDS.map(k => [k, typeof r[k] === "boolean" ? r[k] : d[k]])) as Record<Kind, boolean>;
const hourOf = (v: unknown, d: number) => (Number.isInteger(v) && Number(v) >= 0 && Number(v) <= 23 ? Number(v) : d);

/** O que vem da janela também se verifica. */
export function readWarnings(input: unknown): Warnings {
  const r = obj(input), d = obj(r.discord), q = obj(r.quiet);
  return {
    discord: { attacks: d.attacks === "nobles" || d.attacks === "none" ? d.attacks : "all", mention: d.mention === true, ...readFlags(d, DISCORD) },
    pc: readFlags(obj(r.pc), WARNINGS.pc),
    quiet: { on: q.on === true, from: hourOf(q.from, WARNINGS.quiet.from), to: hourOf(q.to, WARNINGS.quiet.to) },
    nobleAlarm: typeof r.nobleAlarm === "boolean" ? r.nobleAlarm : true
  };
}

/** Das 23 às 8 passa a meia-noite. Horas iguais: o dia todo. */
export const isQuiet = (q: Quiet, hour: number) => q.on && (q.from < q.to ? hour >= q.from && hour < q.to : hour >= q.from || hour < q.to);

/** Nobres e o jogo parado passam sempre: são os que não podem esperar pela manhã. */
export function channels(w: Warnings, e: { kind: NoticeKind; noble?: boolean }, hour: number): { pc: boolean; discord: boolean } {
  const urgent = e.kind === "session" || (e.kind === "attack" && !!e.noble);
  if (!urgent && isQuiet(w.quiet, hour)) return { pc: false, discord: false };
  // O aviso do Windows para os ataques já é dado pela própria Estratega TW2.
  if (e.kind === "attack") return { pc: false, discord: w.discord.attacks === "all" || (w.discord.attacks === "nobles" && !!e.noble) };
  if (e.kind === "update" || e.kind === "info") return { pc: true, discord: false };
  return { pc: w.pc[e.kind], discord: w.discord[e.kind] };
}
