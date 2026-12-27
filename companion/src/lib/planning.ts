// Cálculos de operações, defesa, economia e partilha. Funções puras.
import { RESOURCES, UNIT, barbarianMs, coords, distance, possibleUnits, samePoint, slowest, travelMs } from "./game";
import type { Army, Point, ResourceId, Resources, Unit } from "./game";
import { COMMAND_LABEL, RESOURCE_LABEL, sanitize, storageFull, uid } from "./store";
import type { AppSettings, Command, FarmTarget, Incoming, ModuleId, Player, Report, State, Village } from "./store";
import { HOUR, MINUTE, duration, when } from "./time";

// ---- Ataque ----
export const travel = (from: Point, to: Point, army: Army, s: AppSettings) => {
  const slow = slowest(army);
  return slow ? travelMs(distance(from, to, s.distanceMode), slow.speed, s) : null;
};

/** Farm: ida e volta. Um alvo conta como aldeia bárbara, a menos que esteja na ficha de um jogador.
 *  A volta fica à velocidade normal: o jogo só confirma a redução na ida, e assim nunca dá tropas em casa cedo demais. */
export function farmTrip(from: Point, t: Point & { army: Army }, state: State): { go: number; back: number } | null {
  const back = travel(from, t, t.army, state.settings);
  if (back === null) return null;
  return { go: playerAt(state.players, t) ? back : barbarianMs(distance(from, t, state.settings.distanceMode), t.army, state.settings), back };
}

export type Leg = { village: Point; type: Command["type"]; army: Army; offset: number; player?: string };
export function coordinated(target: Point, arriveAt: number, legs: Leg[], s: AppSettings): Command[] {
  return legs.flatMap(l => {
    const ms = travel(l.village, target, l.army, s);
    return ms === null || samePoint(l.village, target) ? [] : [{
      id: uid(), type: l.type, from: { x: l.village.x, y: l.village.y }, to: target, army: l.army,
      arriveAt: arriveAt + l.offset, travel: ms, note: "", sent: false, player: l.player ?? ""
    }];
  }).sort((a, b) => a.arriveAt - a.travel - (b.arriveAt - b.travel));
}

/** Reparte alvos pelas aldeias (a menos carregada, depois a mais próxima) e espalha os envios pela janela. */
export function fakes(villages: Village[], targets: Point[], army: Army, from: number, to: number, perVillage: number, s: AppSettings, random = Math.random) {
  const load = new Map(villages.map(v => [v.id, 0]));
  const pairs: { v: Village; t: Point }[] = [];
  const skipped: Point[] = [];
  for (const t of targets) {
    const best = villages.filter(v => load.get(v.id)! < perVillage && !samePoint(v, t))
      .sort((a, b) => load.get(a.id)! - load.get(b.id)! || distance(a, t, s.distanceMode) - distance(b, t, s.distanceMode))[0];
    if (!best) { skipped.push(t); continue; }
    load.set(best.id, load.get(best.id)! + 1);
    pairs.push({ v: best, t });
  }
  const slot = (to - from) / Math.max(1, pairs.length);
  const commands = pairs.flatMap(({ v, t }, i): Command[] => {
    const ms = travel(v, t, army, s);
    if (ms === null) return [];
    const launch = Math.ceil((from + slot * (i + random() * 0.9)) / 1000) * 1000;
    return [{ id: uid(), type: "fake", from: { x: v.x, y: v.y }, to: t, army, arriveAt: launch + ms, travel: ms, note: "", sent: false, player: "" }];
  });
  return { commands, skipped };
}

export const LOYALTY_MIN = 20;
export const LOYALTY_MAX = 35;
/** Probabilidade de N nobres chegarem para baixar a lealdade a zero, se cada valor de 20 a 35 for igualmente provável. */
export function conquestChance(loyalty: number, nobles: number): number {
  let dist = new Map([[0, 1]]);
  const p = 1 / (LOYALTY_MAX - LOYALTY_MIN + 1);
  for (let n = 0; n < nobles; n++) {
    const next = new Map<number, number>();
    for (const [sum, q] of dist) for (let d = LOYALTY_MIN; d <= LOYALTY_MAX; d++) {
      const k = Math.min(loyalty, sum + d);
      next.set(k, (next.get(k) ?? 0) + q * p);
    }
    dist = next;
  }
  return dist.get(loyalty) ?? 0;
}

// ---- Defesa ----
export const activeIncomings = (state: State, now: number) => state.incomings.filter(i => !i.resolved && i.arriveAt > now).sort((a, b) => a.arriveAt - b.arriveAt);

export const incomingUnits = (i: Incoming, s: AppSettings) =>
  i.from ? possibleUnits(distance(i.from, i.to, s.distanceMode), i.arriveAt - i.seenAt, s) : [];

/** Só um indício: vários ataques da mesma origem a chegar quase ao mesmo tempo a aldeias diferentes. */
export function fakeHint(i: Incoming, all: Incoming[]): number {
  if (!i.from) return 0;
  const near = all.filter(o => o.from && samePoint(o.from, i.from!) && Math.abs(o.arriveAt - i.arriveAt) <= 30 * MINUTE);
  const villages = new Set(near.map(o => coords(o.to))).size;
  return villages >= 3 ? villages : 0;
}

export type Lane = { key: string; items: Incoming[]; gaps: { from: number; to: number }[]; train: boolean };
/** Ataques por aldeia. Um comboio são dois ou mais a menos de 5 segundos uns dos outros. */
export function lanes(list: Incoming[]): Lane[] {
  const by = new Map<string, Incoming[]>();
  for (const i of [...list].sort((a, b) => a.arriveAt - b.arriveAt)) by.set(coords(i.to), [...(by.get(coords(i.to)) ?? []), i]);
  return [...by].map(([key, items]) => {
    const gaps = items.slice(1).map((i, n) => ({ from: items[n].arriveAt, to: i.arriveAt }));
    return { key, items, gaps, train: gaps.some(g => g.to - g.from <= 5000) };
  });
}

const DEFENDERS = [UNIT.heavy, UNIT.spear, UNIT.archer, UNIT.sword];
/** Que aldeias tuas conseguem pôr defesa em casa antes do ataque, e com que unidades. */
export function supporters(i: Incoming, villages: Village[], s: AppSettings, now: number): { village: Village; units: { unit: Unit; leaveBy: number }[] }[] {
  return villages.filter(v => !samePoint(v, i.to)).map(village => ({
    village,
    units: DEFENDERS.map(unit => ({ unit, leaveBy: i.arriveAt - 1000 - travelMs(distance(village, i.to, s.distanceMode), unit.speed, s) })).filter(x => x.leaveBy > now)
  })).filter(x => x.units.length).sort((a, b) => b.units[0].leaveBy - a.units[0].leaveBy);
}

export function supportRequest(village: Point & { name?: string }, list: Incoming[], needs: string, now: number): string {
  const rows = list.map(i => `- ${when(i.arriveAt, now)} (faltam ${duration(i.arriveAt - now)})${i.from ? ` de ${coords(i.from)}` : ""}`);
  return [`Preciso de apoio em ${village.name ? `${village.name} ` : ""}(${coords(village)}).`, `${list.length} ${list.length === 1 ? "ataque" : "ataques"} a caminho:`, ...rows, ...(needs.trim() ? [`Tropas: ${needs.trim()}`] : [])].join("\n");
}

// ---- Economia ----
export function stockNow(v: Village, now: number): Resources | null {
  if (!v.stock) return null;
  const hours = Math.max(0, now - v.stock.at) / HOUR;
  const at = (id: ResourceId) => {
    const n = v.stock![id] + v.production[id] * hours;
    return Math.floor(v.capacity ? Math.min(Math.max(v.capacity, v.stock![id]), n) : n);
  };
  return { wood: at("wood"), clay: at("clay"), iron: at("iron") };
}

export type Eta = { state: "ready" } | { state: "wait"; at: number; missing: Resources } | { state: "impossible"; reason: string; missing: Resources };
export function goalEta(v: Village, cost: Resources, now: number): Eta | null {
  const have = stockNow(v, now);
  if (!have) return null;
  const missing = { wood: Math.max(0, cost.wood - have.wood), clay: Math.max(0, cost.clay - have.clay), iron: Math.max(0, cost.iron - have.iron) };
  let hours = 0;
  for (const [id] of RESOURCES) {
    if (!missing[id]) continue;
    if (v.capacity && cost[id] > v.capacity) return { state: "impossible", reason: `O armazém não chega para ${cost[id].toLocaleString("pt-PT")} de ${RESOURCE_LABEL[id]}`, missing };
    if (!v.production[id]) return { state: "impossible", reason: `Sem produção de ${RESOURCE_LABEL[id]}`, missing };
    hours = Math.max(hours, missing[id] / v.production[id]);
  }
  return hours ? { state: "wait", at: now + hours * HOUR, missing } : { state: "ready" };
}

// ---- Informação ----
export const playerAt = (players: Player[], p: Point | null) => (p ? players.find(x => x.villages.some(v => samePoint(v, p))) ?? null : null);

/** Quantos ataques registados chegaram ou foram vistos por hora do dia, por jogador. */
export function attackHours(player: Player, incomings: Incoming[]): number[] {
  const hours = Array<number>(24).fill(0);
  for (const i of incomings) if (i.from && player.villages.some(v => samePoint(v, i.from!))) hours[new Date(i.seenAt).getHours()]++;
  return hours;
}

export type Week = { start: number; loot: number; lost: number; killed: number };
export function weekly(reports: Report[], now: number, count = 8): Week[] {
  const monday = new Date(now);
  monday.setHours(0, 0, 0, 0);
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  return Array.from({ length: count }, (_, i) => {
    // setDate em vez de somar milissegundos, por causa das mudanças de hora.
    const start = new Date(monday), end = new Date(monday);
    start.setDate(start.getDate() - 7 * (count - 1 - i));
    end.setDate(end.getDate() - 7 * (count - 2 - i));
    const week = { start: start.getTime(), loot: 0, lost: 0, killed: 0 };
    for (const r of reports) if (r.at >= start.getTime() && r.at < end.getTime()) { week.loot += r.loot; week.lost += r.lost; week.killed += r.killed; }
    return week;
  });
}

export function lootHistory(t: FarmTarget, reports: Report[]): { count: number; mean: number } | null {
  const list = reports.filter(r => r.kind === "farm" && r.where && samePoint(r.where, t));
  return list.length ? { count: list.length, mean: Math.round(list.reduce((n, r) => n + r.loot, 0) / list.length) } : null;
}

// ---- Partilha ----
const PREFIX = "TW2C1:";
export type Shared = Pick<State, "commands" | "targets" | "players">;

export function encodeShare(data: Partial<Shared>): string {
  // Só o necessário: sem histórico de envios nem notas pessoais sobre jogadores.
  const clean = {
    commands: (data.commands ?? []).map(({ type, from, to, army, travel: t, arriveAt, note, player }) => ({ type, from, to, army, travel: t, arriveAt, note, player })),
    targets: (data.targets ?? []).map(({ name, x, y, army }) => ({ name, x, y, army })),
    players: (data.players ?? []).map(({ name, tribe, relation, villages }) => ({ name, tribe, relation, villages }))
  };
  const bytes = new TextEncoder().encode(JSON.stringify(clean));
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return PREFIX + btoa(binary);
}

export function decodeShare(code: string): Shared {
  const compact = code.replace(/\s+/g, "");
  const start = compact.indexOf(PREFIX);
  if (start < 0) throw new Error("Código não reconhecido");
  const body = /^[A-Za-z0-9+/]+=*/.exec(compact.slice(start + PREFIX.length))?.[0] ?? "";
  const data: unknown = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(body), c => c.charCodeAt(0))));
  // Sem identificadores no código, o sanitize cria novos e nunca há colisões com os teus.
  const { commands, targets, players } = sanitize(data);
  return { commands: commands.map(c => ({ ...c, sent: false })), targets, players };
}

/** Prepara os comandos de um código: os de «me» passam a ser teus; os restantes ficam de outra pessoa, sem avisos. */
export function claimCommands(commands: Command[], me: string, existing: Command[], now: number): Command[] {
  return commands.filter(c => (!me || c.player === me) && c.arriveAt > now)
    .map(c => ({ ...c, player: me ? "" : c.player || "Sem nome" }))
    .filter(c => !existing.some(o => samePoint(o.from, c.from) && samePoint(o.to, c.to) && o.arriveAt === c.arriveAt));
}

// ---- O que faço agora? ----
export type Todo = { key: string; urgency: 0 | 1 | 2 | 3; module: ModuleId; title: string; detail: string; at?: number };
/** Tudo o que está pendente, do mais para o menos urgente. */
export function todo(state: State, now: number): Todo[] {
  const list: Todo[] = [];
  const village = (id: string) => state.villages.find(v => v.id === id)?.name ?? "Sem aldeia";
  for (const c of state.commands) {
    const leave = c.arriveAt - c.travel;
    if (c.sent || c.player || c.arriveAt <= now || leave - now > 15 * MINUTE) continue;
    list.push({ key: c.id, urgency: 0, module: "commands", at: leave, title: `${leave <= now ? "Enviar já" : "Preparar"}: ${COMMAND_LABEL[c.type].toLowerCase()} para ${coords(c.to)}`, detail: `De ${coords(c.from)}` });
  }
  for (const i of activeIncomings(state, now)) {
    const open = i.checks.filter(x => !x).length;
    if (open) list.push({ key: i.id, urgency: i.arriveAt - now < HOUR ? 0 : 1, module: "defense", at: i.arriveAt, title: `Preparar defesa de ${coords(i.to)}`, detail: `${open} ${open === 1 ? "passo" : "passos"} por fazer` });
  }
  // Aldeias com uma obra a decorrer, ou já com uma sugestão: não vale a pena sugerir outra.
  const busy = new Set(state.tasks.filter(t => !t.done && t.endsAt).map(t => t.villageId));
  for (const t of state.tasks) {
    if (t.done) continue;
    if (t.endsAt && t.endsAt <= now) list.push({ key: t.id, urgency: 1, module: "builder", title: `Confirmar ${t.building} nível ${t.level}`, detail: village(t.villageId) });
    if (!busy.has(t.villageId)) { busy.add(t.villageId); list.push({ key: t.id, urgency: 2, module: "builder", title: `Começar ${t.building} nível ${t.level}`, detail: village(t.villageId) }); }
  }
  for (const r of state.recruits) {
    if (r.endsAt && r.endsAt <= now) list.push({ key: r.id, urgency: 1, module: "recruiter", title: `Atualizar ${UNIT[r.unit].name}: recrutamento terminado`, detail: village(r.villageId) });
    else if (!r.endsAt && r.have < r.goal) list.push({ key: r.id, urgency: 3, module: "recruiter", title: `Recrutar ${(r.goal - r.have).toLocaleString("pt-PT")} ${UNIT[r.unit].name}`, detail: village(r.villageId) });
  }
  for (const v of state.villages) {
    const next = storageFull(v).sort((a, b) => a.at - b.at)[0];
    if (next && next.at - now < HOUR) list.push({ key: `s${v.id}`, urgency: 1, module: "market", at: next.at, title: `Gastar ${RESOURCE_LABEL[next.id]} em ${v.name}`, detail: next.at <= now ? "Armazém cheio" : "Armazém quase cheio" });
  }
  for (const g of state.goals) {
    const v = state.villages.find(x => x.id === g.villageId);
    if (v && goalEta(v, g.cost, now)?.state === "ready") list.push({ key: g.id, urgency: 1, module: "market", title: `Já tens recursos para ${g.name}`, detail: v.name });
  }
  const free = state.targets.filter(t => !t.returnAt || t.returnAt <= now).length;
  if (free) list.push({ key: "farm", urgency: 2, module: "farm", title: `Enviar farm: ${free} ${free === 1 ? "alvo livre" : "alvos livres"}`, detail: "Por distância no módulo Farm" });
  return list.sort((a, b) => a.urgency - b.urgency || (a.at ?? Infinity) - (b.at ?? Infinity));
}
