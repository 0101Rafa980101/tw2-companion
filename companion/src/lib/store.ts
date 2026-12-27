import { BUILDINGS, RESOURCES, UNIT, UNITS, maxLevel, parseCoords } from "./game";
import type { Army, DistanceMode, Point, ResourceId, Resources, UnitId } from "./game";

/** Recursos contados à hora `at`; a partir daí a app soma a produção. */
export type Stock = Resources & { at: number };
export type Village = Point & { id: string; name: string; stock?: Stock; production: Resources; capacity: number };
export type FarmTarget = Point & { id: string; name: string; note: string; army: Army; lastSent?: number; returnAt?: number };
export type BuildTask = { id: string; building: string; level: number; villageId: string; done: boolean; endsAt?: number };
export type RecruitGoal = { id: string; villageId: string; unit: UnitId; goal: number; have: number; endsAt?: number };
export type CommandType = "attack" | "support" | "fake" | "noble";
export type Command = { id: string; type: CommandType; from: Point; to: Point; army: Army; arriveAt: number; travel: number; note: string; sent: boolean;
  /** Vazio = és tu que envias. Caso contrário é de um aliado e serve só para partilhar. */
  player: string;
};
export type Incoming = { id: string; to: Point; from: Point | null; seenAt: number; arriveAt: number; note: string; checks: boolean[]; resolved: boolean };
export type Trade = { id: string; at: number; give: ResourceId; giveAmount: number; get: ResourceId; getAmount: number; arriveAt?: number };
export type Goal = { id: string; name: string; villageId: string; cost: Resources };
export type Relation = "enemy" | "ally" | "neutral";
export type Player = { id: string; name: string; tribe: string; relation: Relation; villages: Point[]; note: string };
export type Zone = Point & { id: string; name: string; radius: number };
export type ReportKind = "farm" | "attack" | "defense";
export type Report = { id: string; at: number; kind: ReportKind; where: Point | null; loot: number; lost: number; killed: number; note: string };
export type ModuleId = "farm" | "builder" | "recruiter" | "market" | "defense" | "commands";
export const MODULES: readonly ModuleId[] = ["farm", "builder", "recruiter", "market", "defense", "commands"];
export type LogEntry = { id: string; at: number; module: ModuleId; text: string };
/** Regras de um mundo. */
export type AppSettings = { worldSpeed: number; unitSpeed: number; barbarianSpeed: number; distanceMode: DistanceMode; merchantCapacity: number };
export type Template = { id: string; name: string; army: Army };
export type BuildPlan = { id: string; name: string; steps: { building: string; level: number }[] };
/** Preferências comuns a todos os mundos. */
export type Prefs = {
  alarmLead: number; sound: boolean; openGameOnStart: boolean; closeToTray: boolean;
  quiet: boolean; quietFrom: number; quietTo: number; playerName: string;
  /** Ler as aldeias da página do jogo. Desligado até o jogador aceitar o risco. */
  detect: boolean;
  /** Carregar a Estratega TW2 na página do jogo. */
  estratega: boolean;
  /** Mostrar a barra e os avisos dos painéis de planeamento. */
  tools: boolean;
  /** Voltar a ligar as partes da Estratega TW2 que estavam ligadas. */
  resume: boolean;
  summary: boolean; summaryHour: number;
  /** Abrir a aplicação com o Windows. */
  autostart: boolean;
  templates: Template[]; buildPlans: BuildPlan[];
};
export type State = {
  version: 1; villages: Village[]; targets: FarmTarget[]; tasks: BuildTask[]; recruits: RecruitGoal[];
  commands: Command[]; incomings: Incoming[]; trades: Trade[];
  goals: Goal[]; players: Player[]; zones: Zone[]; reports: Report[]; notes: string; settings: AppSettings;
  /** Avisos ligados por módulo. */
  reminders: Record<ModuleId, boolean>; log: LogEntry[];
};
export type ListKey = "villages" | "targets" | "tasks" | "recruits" | "commands" | "incomings" | "trades" | "goals" | "players" | "zones" | "reports";
export type World = { id: string; name: string; state: State; /** Identificador do mundo no jogo, quando foi detetado. */ gameId?: string };
export type SavedTab = { worldId: string; origin: string; /** Endereço do mundo aberto, para voltar direto a ele. */ game?: string; name?: string };
export type Root = { version: 2; active: string; worlds: World[]; prefs: Prefs; tabs: SavedTab[] };

export const STORAGE_KEY = "tw2.root";
export const V04_KEY = "tw2.state";
export const CHECKLIST = [
  "Confirmar origem e hora de chegada", "Verificar tropas defensivas disponíveis",
  "Pedir apoio às aldeias próximas", "Confirmar muralha", "Pôr recursos e tropas de ataque a salvo"
];
export const DEFAULT_SETTINGS: AppSettings = {
  worldSpeed: 1, unitSpeed: 1, barbarianSpeed: 2, distanceMode: "hex", merchantCapacity: 1000
};
export const DEFAULT_PREFS: Prefs = {
  alarmLead: 2, sound: true, openGameOnStart: true, closeToTray: true, quiet: false, quietFrom: 23, quietTo: 8,
  playerName: "", detect: false, estratega: true, tools: false, resume: true, summary: true, summaryHour: 22, autostart: false, templates: [], buildPlans: []
};
export const NO_RESOURCES: Resources = { wood: 0, clay: 0, iron: 0 };
const allOn = () => Object.fromEntries(MODULES.map(m => [m, true])) as Record<ModuleId, boolean>;
export const LOG_LIMIT = 300;
export const emptyState = (): State => ({
  version: 1, villages: [], targets: [], tasks: [], recruits: [], commands: [], incomings: [], trades: [],
  goals: [], players: [], zones: [], reports: [],
  notes: "", settings: { ...DEFAULT_SETTINGS }, reminders: allOn(), log: []
});

let counter = 0;
export const uid = () => `${Date.now().toString(36)}-${(counter++).toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

// ---- Validação: tudo o que vem do disco ou de um ficheiro importado passa por aqui. ----
type Raw = Record<string, unknown>;
const isObject = (v: unknown): v is Raw => typeof v === "object" && v !== null && !Array.isArray(v);
const text = (v: unknown, max = 200) => (typeof v === "string" ? v.slice(0, max) : "");
const num = (v: unknown, min: number, max: number, fallback: number) =>
  typeof v === "number" && Number.isFinite(v) && v >= min && v <= max ? v : fallback;
const time = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v > 0 && v < 8.64e15 ? v : undefined);
const oneOf = <T extends string>(v: unknown, options: readonly T[]): T | undefined => options.find(o => o === v);
const RES: readonly ResourceId[] = ["wood", "clay", "iron"];

function point(v: unknown): Point | null {
  if (!isObject(v)) return null;
  const x = num(v.x, 0, 999, -1);
  const y = num(v.y, 0, 999, -1);
  return Number.isInteger(x) && Number.isInteger(y) && x >= 0 && y >= 0 ? { x, y } : null;
}
function resources(v: unknown): Resources {
  const raw = isObject(v) ? v : {};
  return { wood: num(raw.wood, 0, 1e9, 0), clay: num(raw.clay, 0, 1e9, 0), iron: num(raw.iron, 0, 1e9, 0) };
}
function army(v: unknown): Army {
  const result: Army = {};
  if (isObject(v)) for (const { id } of UNITS) {
    const n = Math.floor(num(v[id], 0, 1e6, 0));
    if (n > 0) result[id] = n;
  }
  return result;
}
function list<T extends { id: string }>(v: unknown, parse: (raw: Raw, id: string) => T | null): T[] {
  if (!Array.isArray(v)) return [];
  const seen = new Set<string>();
  return v.flatMap(raw => {
    if (!isObject(raw)) return [];
    let id = text(raw.id, 60);
    if (!id || seen.has(id)) id = uid();
    seen.add(id);
    const item = parse(raw, id);
    return item ? [item] : [];
  });
}

export function sanitize(input: unknown): State {
  const raw = isObject(input) ? input : {};
  const s = isObject(raw.settings) ? raw.settings : {};
  const d = DEFAULT_SETTINGS;
  const reminders = isObject(raw.reminders) ? raw.reminders : {};
  return {
    version: 1,
    villages: list(raw.villages, (r, id) => { const p = point(r); 
      const at = isObject(r.stock) ? time(r.stock.at) : undefined;
      return p && { id, ...p, name: text(r.name, 60) || "Aldeia", production: resources(r.production), capacity: num(r.capacity, 0, 1e9, 0), stock: at ? { ...resources(r.stock), at } : undefined };
    }),
    targets: list(raw.targets, (r, id) => {
      const p = point(r);
      return p && { id, ...p, name: text(r.name, 60) || "Alvo", note: text(r.note), army: army(r.army), lastSent: time(r.lastSent), returnAt: time(r.returnAt) };
    }),
    tasks: list(raw.tasks, (r, id) => {
      const building = text(r.building, 60);
      return building ? { id, building, level: Math.floor(num(r.level, 1, maxLevel(building), 1)), villageId: text(r.villageId, 60), done: r.done === true, endsAt: time(r.endsAt) } : null;
    }),
    recruits: list(raw.recruits, (r, id) => {
      const unit = oneOf(r.unit, UNITS.map(x => x.id));
      return unit ? { id, unit, villageId: text(r.villageId, 60), goal: Math.floor(num(r.goal, 0, 1e6, 0)), have: Math.floor(num(r.have, 0, 1e6, 0)), endsAt: time(r.endsAt) } : null;
    }),
    commands: list(raw.commands, (r, id) => {
      const from = point(r.from), to = point(r.to), arriveAt = time(r.arriveAt);
      return from && to && arriveAt ? {
        id, from, to, arriveAt, type: oneOf(r.type, ["attack", "support", "fake", "noble"] as const) ?? "attack",
        army: army(r.army), travel: num(r.travel, 0, 1e10, 0), note: text(r.note), sent: r.sent === true, player: text(r.player, 60)
      } : null;
    }),
    incomings: list(raw.incomings, (r, id) => {
      const to = point(r.to), arriveAt = time(r.arriveAt);
      const checks = Array.isArray(r.checks) ? r.checks : [];
      return to && arriveAt ? {
        id, to, from: point(r.from), arriveAt, seenAt: time(r.seenAt) ?? arriveAt, note: text(r.note),
        checks: CHECKLIST.map((_, i) => checks[i] === true), resolved: r.resolved === true
      } : null;
    }),
    trades: list(raw.trades, (r, id) => {
      const give = oneOf(r.give, RES), get = oneOf(r.get, RES), at = time(r.at);
      return give && get && at ? { id, at, give, get, giveAmount: num(r.giveAmount, 0, 1e9, 0), getAmount: num(r.getAmount, 0, 1e9, 0), arriveAt: time(r.arriveAt) } : null;
    }),
    goals: list(raw.goals, (r, id) => ({ id, name: text(r.name, 80) || "Meta", villageId: text(r.villageId, 60), cost: resources(r.cost) })),
    players: list(raw.players, (r, id) => ({
      id, name: text(r.name, 60) || "Jogador", tribe: text(r.tribe, 30), note: text(r.note, 2000),
      relation: oneOf(r.relation, ["enemy", "ally", "neutral"] as const) ?? "neutral",
      villages: Array.isArray(r.villages) ? r.villages.flatMap(v => point(v) ?? []).slice(0, 2000) : []
    })),
    zones: list(raw.zones, (r, id) => { const p = point(r); return p && { id, ...p, name: text(r.name, 60) || "Zona", radius: num(r.radius, 0.5, 200, 5) }; }),
    reports: list(raw.reports, (r, id) => {
      const at = time(r.at), kind = oneOf(r.kind, ["farm", "attack", "defense"] as const);
      return at && kind ? { id, at, kind, where: point(r.where), loot: num(r.loot, 0, 1e9, 0), lost: num(r.lost, 0, 1e9, 0), killed: num(r.killed, 0, 1e9, 0), note: text(r.note) } : null;
    }),
    notes: text(raw.notes, 100000),
    reminders: Object.fromEntries(MODULES.map(m => [m, reminders[m] !== false])) as Record<ModuleId, boolean>,
    log: list(raw.log, (r, id) => {
      const module = oneOf(r.module, MODULES), at = time(r.at);
      return module && at ? { id, module, at, text: text(r.text) } : null;
    }).slice(0, LOG_LIMIT),
    settings: {
      worldSpeed: num(s.worldSpeed, 0.1, 100, d.worldSpeed), unitSpeed: num(s.unitSpeed, 0.1, 100, d.unitSpeed), barbarianSpeed: num(s.barbarianSpeed, 0.1, 100, d.barbarianSpeed),
      distanceMode: oneOf(s.distanceMode, ["hex", "square"] as const) ?? d.distanceMode,
      merchantCapacity: Math.floor(num(s.merchantCapacity, 1, 1e6, d.merchantCapacity))
    }
  };
}

export function sanitizePrefs(input: unknown): Prefs {
  const r = isObject(input) ? input : {};
  const d = DEFAULT_PREFS;
  const flag = (v: unknown, fallback: boolean) => (typeof v === "boolean" ? v : fallback);
  return {
    alarmLead: num(r.alarmLead, 0, 120, d.alarmLead), sound: flag(r.sound, d.sound),
    openGameOnStart: flag(r.openGameOnStart, d.openGameOnStart), closeToTray: flag(r.closeToTray, d.closeToTray),
    quiet: flag(r.quiet, d.quiet), quietFrom: Math.floor(num(r.quietFrom, 0, 23, d.quietFrom)), quietTo: Math.floor(num(r.quietTo, 0, 23, d.quietTo)),
    playerName: text(r.playerName, 60), detect: r.detect === true, estratega: flag(r.estratega, d.estratega), tools: flag(r.tools, d.tools),
    resume: flag(r.resume, d.resume), summary: flag(r.summary, d.summary), summaryHour: Math.floor(num(r.summaryHour, 0, 23, d.summaryHour)), autostart: flag(r.autostart, d.autostart),
    templates: list(r.templates, (t, id) => ({ id, name: text(t.name, 40) || "Modelo", army: army(t.army) })),
    buildPlans: list(r.buildPlans, (t, id) => ({
      id, name: text(t.name, 40) || "Plano",
      steps: Array.isArray(t.steps) ? t.steps.flatMap(x => {
        if (!isObject(x) || !BUILDINGS.some(b => b.name === x.building)) return [];
        const building = text(x.building, 60);
        return [{ building, level: Math.floor(num(x.level, 1, maxLevel(building), 1)) }];
      }) : []
    }))
  };
}

export const newWorld = (name: string, state = emptyState()): World => ({ id: uid(), name, state });

export function emptyRoot(): Root {
  const world = newWorld("Mundo 1");
  return { version: 2, active: world.id, worlds: [world], prefs: { ...DEFAULT_PREFS }, tabs: [] };
}

export function sanitizeRoot(input: unknown): Root {
  const raw = isObject(input) ? input : {};
  const worlds = list(raw.worlds, (r, id): World => ({ id, name: text(r.name, 40) || "Mundo", state: sanitize(r.state), gameId: text(r.gameId, 40) || undefined }));
  if (!worlds.length) worlds.push(newWorld("Mundo 1"));
  return {
    version: 2, worlds, prefs: sanitizePrefs(raw.prefs),
    active: worlds.find(w => w.id === raw.active)?.id ?? worlds[0].id,
    tabs: Array.isArray(raw.tabs) ? raw.tabs.filter(isObject).slice(0, 12).flatMap(t => {
      const world = worlds.find(w => w.id === t.worldId);
      const game = gameLink(t.game);
      return world ? [{ worldId: world.id, origin: gameOrigin(t.origin), ...(game ? { game, ...(typeof t.name === "string" && t.name ? { name: text(t.name, 40) } : {}) } : {}) }] : [];
    }) : []
  };
}

export const GAME_URL = "https://www.tribalwars2.com/";
/** O endereço de um mundo, só com o mundo e a personagem: nunca o token nem o resto. */
export function gameLink(url: unknown): string | undefined {
  try {
    const u = new URL(String(url)), world = u.searchParams.get("world") ?? "", character = u.searchParams.get("character_id") ?? "";
    if (u.protocol !== "https:" || !u.hostname.endsWith(".tribalwars2.com") || u.pathname !== "/game.php") return undefined;
    if (!/^\w{1,20}$/.test(world) || !/^\d{1,15}$/.test(character)) return undefined;
    return `${u.origin}/game.php?world=${world}&character_id=${character}`;
  } catch {
    return undefined;
  }
}
/** Só guardamos o servidor (ex.: pt.tribalwars2.com), nunca o resto do endereço. */
export function gameOrigin(url: unknown): string {
  try {
    const u = new URL(String(url));
    if (u.protocol === "https:" && (u.hostname === "tribalwars2.com" || u.hostname.endsWith(".tribalwars2.com"))) return `${u.origin}/`;
  } catch { /* endereço inválido */ }
  return GAME_URL;
}

// ---- Migração da v0.3 ----
const DEMO_TARGETS = ["Aldeia abandonada498|501", "Barbarian Village503|497", "Aldeia abandonada496|496"];
const DEMO_TASKS = ["Quartel18", "Ferreiro15", "Armazém22"];

export function migrateV03(storage: Pick<Storage, "getItem">): Root {
  const read = (key: string): unknown => {
    try { return JSON.parse(storage.getItem(key) ?? "null"); } catch { return null; }
  };
  const rows = (key: string) => { const v = read(key); return Array.isArray(v) ? v.filter(isObject) : []; };
  const state = emptyState();
  for (const t of rows("tw2.targets")) {
    if (DEMO_TARGETS.includes(`${t.name}${t.coords}`)) continue;
    const p = parseCoords(text(t.coords));
    // Na v0.3 o campo aceitava qualquer texto; o que não for coordenada vai para as notas em vez de se perder.
    if (!p) { state.notes += `Alvo importado da v0.3: ${text(t.coords)}\n`; continue; }
    const troops = text(t.troops);
    state.targets.push({ id: uid(), ...p, name: text(t.name, 60) || "Alvo", note: troops === "A definir" ? "" : troops, army: {} });
  }
  for (const t of rows("tw2.tasks")) {
    if (DEMO_TASKS.includes(`${t.name}${t.level}`)) continue;
    const building = text(t.name, 60);
    if (building) state.tasks.push({ id: uid(), building, level: num(t.level, 1, 30, 1), villageId: "", done: false });
  }
  return rootFrom(state, { openGameOnStart: read("tw2.launchGameOnStart") });
}

function rootFrom(state: unknown, prefs: unknown): Root {
  const world = newWorld("Mundo 1", sanitize(state));
  return { version: 2, active: world.id, worlds: [world], prefs: sanitizePrefs(prefs), tabs: [] };
}

export function loadRoot(storage: Pick<Storage, "getItem" | "setItem">): Root {
  for (const key of [STORAGE_KEY, V04_KEY]) {
    const raw = storage.getItem(key);
    if (raw === null) continue;
    try {
      const data: unknown = JSON.parse(raw);
      // Na v0.4 havia um só mundo e as preferências estavam dentro das definições.
      return key === STORAGE_KEY ? sanitizeRoot(data) : rootFrom(data, isObject(data) ? data.settings : null);
    } catch {
      storage.setItem(`${key}.corrompido`, raw);
      return emptyRoot();
    }
  }
  return migrateV03(storage);
}

/** Lê uma cópia de segurança (v0.4 ou posterior); lança erro se o ficheiro não for nosso. */
export function parseBackup(content: string): Root {
  const raw: unknown = JSON.parse(content);
  if (isObject(raw) && raw.version === 2 && Array.isArray(raw.worlds)) return sanitizeRoot(raw);
  if (isObject(raw) && raw.version === 1 && Array.isArray(raw.villages) && isObject(raw.settings)) return rootFrom(raw, raw.settings);
  throw new Error("Ficheiro não reconhecido");
}

/** Hora a que cada recurso enche o armazém. */
export function storageFull(v: Village): { id: ResourceId; at: number }[] {
  if (!v.stock || !v.capacity) return [];
  const { stock } = v;
  return RESOURCES.flatMap(([id]) => (v.production[id] > 0 ? [{ id, at: stock.at + Math.max(0, (v.capacity - stock[id]) / v.production[id]) * 3600000 }] : []));
}

// ---- Avisos ----
export type AppEvent = { key: string; at: number; module: ModuleId; title: string; detail: string; /** Avisa com antecedência. */ early: boolean };
const p2s = (p: Point) => `${p.x}|${p.y}`;
export const COMMAND_LABEL: Record<CommandType, string> = { attack: "Ataque", support: "Apoio", fake: "Fake", noble: "Nobre" };
export const RESOURCE_LABEL: Record<ResourceId, string> = { wood: "madeira", clay: "argila", iron: "ferro" };

export function upcomingEvents(state: State, now: number): AppEvent[] {
  const village = (id: string) => state.villages.find(v => v.id === id)?.name ?? "Sem aldeia";
  const events: AppEvent[] = [
    ...state.commands.filter(c => !c.sent && !c.player).map(c => ({
      key: `c:${c.id}:${c.arriveAt - c.travel}`, at: c.arriveAt - c.travel, module: "commands" as const, early: true,
      title: `Enviar ${COMMAND_LABEL[c.type].toLowerCase()} para ${p2s(c.to)}`, detail: `De ${p2s(c.from)}`
    })),
    ...state.incomings.filter(i => !i.resolved).map(i => ({
      key: `i:${i.id}:${i.arriveAt}`, at: i.arriveAt, module: "defense" as const, early: true,
      title: `Ataque chega a ${p2s(i.to)}`, detail: i.from ? `De ${p2s(i.from)}` : "Origem desconhecida"
    })),
    ...state.targets.filter(t => t.returnAt).map(t => ({
      key: `r:${t.id}:${t.returnAt}`, at: t.returnAt!, module: "farm" as const, early: false,
      title: `Tropas de volta de ${p2s(t)}`, detail: t.name
    })),
    ...state.tasks.filter(t => t.endsAt && !t.done).map(t => ({
      key: `b:${t.id}:${t.endsAt}`, at: t.endsAt!, module: "builder" as const, early: false,
      title: `Construção terminada: ${t.building} nível ${t.level}`, detail: village(t.villageId)
    })),
    ...state.recruits.filter(r => r.endsAt).map(r => ({
      key: `t:${r.id}:${r.endsAt}`, at: r.endsAt!, module: "recruiter" as const, early: false,
      title: `Recrutamento pronto: ${UNIT[r.unit].name}`, detail: village(r.villageId)
    })),
    ...state.trades.filter(t => t.arriveAt).map(t => ({
      key: `m:${t.id}:${t.arriveAt}`, at: t.arriveAt!, module: "market" as const, early: false,
      title: "Mercadores chegaram", detail: `${t.getAmount.toLocaleString("pt-PT")} de ${RESOURCE_LABEL[t.get]}`
    })),
    ...state.villages.flatMap(v => storageFull(v).map(f => ({
      key: `s:${v.id}:${f.id}:${Math.round(f.at)}`, at: f.at, module: "market" as const, early: true,
      title: `Armazém cheio de ${RESOURCE_LABEL[f.id]}`, detail: v.name
    })))
  ];
  return events.filter(e => e.at > now).sort((a, b) => a.at - b.at);
}

/** Avisos a dar agora. Uns avisam também com antecedência; o resto só quando termina. */
export function dueAlarms(state: State, prefs: Prefs, now: number, fired: ReadonlySet<string>) {
  const lead = prefs.alarmLead * 60000;
  const due: { id: string; event: AppEvent; early: boolean }[] = [];
  // Margem de 5 s para o caso de um tique do relógio se atrasar.
  for (const event of upcomingEvents(state, now - 5000)) {
    if (!state.reminders[event.module]) continue;
    const early = event.at > now;
    const id = `${event.key}:${early ? "lead" : "now"}`;
    if (fired.has(id)) continue;
    if (early && (event.at - now > lead || !event.early)) continue;
    due.push({ id, event, early });
  }
  return due;
}

/** No horário de silêncio só os ataques a chegar fazem som. */
export function isQuiet(prefs: Prefs, now: number): boolean {
  if (!prefs.quiet || prefs.quietFrom === prefs.quietTo) return false;
  const h = new Date(now).getHours();
  return prefs.quietFrom < prefs.quietTo ? h >= prefs.quietFrom && h < prefs.quietTo : h >= prefs.quietFrom || h < prefs.quietTo;
}
