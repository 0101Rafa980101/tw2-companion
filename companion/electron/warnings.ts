// Que avisos vão para o Discord. Escolhe-se em Definições > Avisos no Discord.
import type { GameEvent } from "./bridge";

export type Discord = { attacks: "all" | "nobles" | "none"; full: boolean; stopped: boolean; session: boolean; summary: boolean };
export const DISCORD: Discord = { attacks: "all", full: false, stopped: true, session: true, summary: true };

/** O que vem da janela também se verifica. */
export function readDiscord(input: unknown): Discord {
  const r = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const flag = (key: "full" | "stopped" | "session" | "summary") => (typeof r[key] === "boolean" ? r[key] : DISCORD[key]);
  return { attacks: r.attacks === "nobles" || r.attacks === "none" || r.attacks === "all" ? r.attacks : DISCORD.attacks, full: flag("full"), stopped: flag("stopped"), session: flag("session"), summary: flag("summary") };
}

export function wantsEvent(d: Discord, e: Pick<GameEvent, "type" | "noble">): boolean {
  if (e.type !== "attack") return d[e.type];
  return d.attacks === "all" || (d.attacks === "nobles" && e.noble);
}
