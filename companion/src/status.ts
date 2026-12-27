import { coords } from "./lib/game";
import { COMMAND_LABEL, RESOURCE_LABEL, storageFull, upcomingEvents } from "./lib/store";
import type { ModuleId, State } from "./lib/store";
import { duration } from "./lib/time";

export type Status = { dot: "green" | "red" | "amber" | "grey"; text: string };
export const MODULE_LABEL: Record<ModuleId, string> = {
  farm: "Farm", builder: "Construção", recruiter: "Recrutamento", market: "Mercado", defense: "Defesa", commands: "Comandos"
};

/** O que cada módulo tem para dizer agora. Vermelho = precisa de ti. */
export function moduleStatus(state: State, module: ModuleId, now: number): Status {
  const next = upcomingEvents(state, now).find(e => e.module === module);
  const left = next ? duration(next.at - now) : "";
  switch (module) {
    case "farm": {
      const free = state.targets.filter(t => !t.returnAt || t.returnAt <= now).length;
      if (!state.targets.length) return { dot: "grey", text: "Sem alvos na lista" };
      return free ? { dot: "green", text: `${free} de ${state.targets.length} alvos livres` } : { dot: "amber", text: `Tudo enviado, primeiras tropas em ${left}` };
    }
    case "builder": {
      const open = state.tasks.filter(t => !t.done);
      const ended = open.filter(t => t.endsAt && t.endsAt <= now);
      if (ended.length) return { dot: "red", text: `Terminou: ${ended[0].building} nível ${ended[0].level}` };
      if (next) return { dot: "green", text: `${next.title.replace("Construção terminada: ", "")}, faltam ${left}` };
      return open.length ? { dot: "amber", text: `A seguir: ${open[0].building} nível ${open[0].level}` } : { dot: "grey", text: "Fila vazia" };
    }
    case "recruiter": {
      if (state.recruits.some(r => r.endsAt && r.endsAt <= now)) return { dot: "red", text: "Recrutamento terminado, atualiza as tropas" };
      if (next) return { dot: "green", text: `A recrutar, faltam ${left}` };
      const missing = state.recruits.reduce((n, r) => n + Math.max(0, r.goal - r.have), 0);
      if (!state.recruits.length) return { dot: "grey", text: "Sem objetivos" };
      return missing ? { dot: "amber", text: `Faltam ${missing.toLocaleString("pt-PT")} unidades` } : { dot: "green", text: "Objetivos cumpridos" };
    }
    case "market": {
      if (next?.title.startsWith("Armazém") && next.at - now < 3600000) return { dot: "red", text: `${next.detail}: ${next.title.toLowerCase()} em ${left}` };
      if (state.villages.some(v => storageFull(v).some(f => f.at <= now))) return { dot: "red", text: "Há um armazém cheio" };
      if (next) return { dot: "green", text: `${next.title} em ${left}` };
      const last = state.trades[0];
      return last ? { dot: "grey", text: `Última troca: ${RESOURCE_LABEL[last.give]} por ${RESOURCE_LABEL[last.get]}` } : { dot: "grey", text: "Sem trocas registadas" };
    }
    case "defense": {
      const coming = state.incomings.filter(i => !i.resolved && i.arriveAt > now).length;
      return next ? { dot: "red", text: `${coming} a caminho, próximo em ${left}` } : { dot: "grey", text: "Nenhum ataque registado" };
    }
    case "commands": {
      const late = state.commands.filter(c => !c.sent && !c.player && c.arriveAt - c.travel <= now && c.arriveAt > now);
      if (late.length) return { dot: "red", text: `Hora de enviar: ${COMMAND_LABEL[late[0].type].toLowerCase()} para ${coords(late[0].to)}` };
      return next ? { dot: "green", text: `Próximo envio em ${left}` } : { dot: "grey", text: "Nada planeado" };
    }
  }
}

export const fieldsText = (n: number) => `${n.toLocaleString("pt-PT", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} campos`;

