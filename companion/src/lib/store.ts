/** Que avisos vão para o Discord. */
export const ALERTS = ["session", "stopped", "commander", "full", "soon", "idle", "goal", "target", "nobles", "summary", "weekly"] as const;
export type Alert = (typeof ALERTS)[number];
export type DiscordPrefs = { attacks: "all" | "nobles" | "none"; /** @everyone quando há nobres. */ mention: boolean } & Record<Alert, boolean>;
/** Preferências. As das versões antigas (`detect` e outras) ficam guardadas sem serem usadas. */
export type Prefs = {
  openGameOnStart: boolean; closeToTray: boolean;
  /** Carregar a Estratega TW2 na página do jogo. */
  estratega: boolean;
  /** Voltar a ligar as partes da Estratega TW2 que estavam ligadas. */
  resume: boolean;
  summary: boolean; summaryHour: number;
  /** Abrir a aplicação com o Windows. */
  autostart: boolean;
  discord: DiscordPrefs;
  /** Avisos do Windows. */
  pc: Record<Alert, boolean>;
  quiet: { on: boolean; from: number; to: number };
  nobleAlarm: boolean;
  [old: string]: unknown;
};
/** `state` são as listas dos painéis que existiram até à 0.8: guardam-se tal como estão, para as cópias e para voltar atrás. */
export type World = { id: string; name: string; state: unknown; [old: string]: unknown };
export type SavedTab = { worldId: string; origin: string; /** Endereço do mundo aberto, para voltar direto a ele. */ game?: string; name?: string };
export type Root = { version: 2; active: string; worlds: World[]; prefs: Prefs; tabs: SavedTab[] };

export const STORAGE_KEY = "tw2.root";
export const V04_KEY = "tw2.state";
const alerts = (on: readonly Alert[]) => Object.fromEntries(ALERTS.map(k => [k, on.includes(k)])) as Record<Alert, boolean>;
export const DEFAULT_PREFS: Prefs = { openGameOnStart: true, closeToTray: true, estratega: true, resume: true, summary: true, summaryHour: 22, autostart: false, discord: { attacks: "all", mention: false, ...alerts(["session", "stopped", "commander", "summary", "weekly"]) }, pc: { ...alerts(ALERTS), soon: false }, quiet: { on: false, from: 23, to: 8 }, nobleAlarm: true };

let counter = 0;
export const uid = () => `${Date.now().toString(36)}-${(counter++).toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

// ---- Validação: tudo o que vem do disco ou de um ficheiro importado passa por aqui. ----
type Raw = Record<string, unknown>;
const isObject = (v: unknown): v is Raw => typeof v === "object" && v !== null && !Array.isArray(v);
const text = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");

export function sanitizePrefs(input: unknown): Prefs {
  const r = isObject(input) ? input : {};
  const d = DEFAULT_PREFS;
  const flag = (key: string) => (typeof r[key] === "boolean" ? r[key] : d[key]) as boolean;
  const hour = (v: unknown, other: number) => (typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= 23 ? v : other);
  const w = isObject(r.discord) ? r.discord : {}, q = isObject(r.quiet) ? r.quiet : {};
  const choices = (v: unknown, other: Record<Alert, boolean>) => Object.fromEntries(ALERTS.map(k => [k, isObject(v) && typeof v[k] === "boolean" ? v[k] : other[k]])) as Record<Alert, boolean>;
  return {
    ...r, openGameOnStart: flag("openGameOnStart"), closeToTray: flag("closeToTray"), estratega: flag("estratega"),
    discord: { attacks: w.attacks === "nobles" || w.attacks === "none" ? w.attacks : "all", mention: w.mention === true, ...choices(w, d.discord) },
    pc: choices(r.pc, d.pc), nobleAlarm: flag("nobleAlarm"), quiet: { on: q.on === true, from: hour(q.from, d.quiet.from), to: hour(q.to, d.quiet.to) },
    resume: flag("resume"), summary: flag("summary"), autostart: flag("autostart"),
    summaryHour: hour(r.summaryHour, d.summaryHour)
  };
}

function rootFrom(state: unknown, prefs: unknown): Root {
  const world: World = { id: uid(), name: "Mundo 1", state };
  return { version: 2, active: world.id, worlds: [world], prefs: sanitizePrefs(prefs), tabs: [] };
}
export const emptyRoot = () => rootFrom({}, null);

export function sanitizeRoot(input: unknown): Root {
  const raw = isObject(input) ? input : {};
  const seen = new Set<string>();
  const worlds = (Array.isArray(raw.worlds) ? raw.worlds : []).filter(isObject).map((w): World => {
    let id = text(w.id, 60);
    if (!id || seen.has(id)) id = uid();
    seen.add(id);
    return { ...w, id, name: text(w.name, 40) || "Mundo", state: w.state };
  });
  if (!worlds.length) worlds.push(...emptyRoot().worlds);
  return {
    version: 2, worlds, prefs: sanitizePrefs(raw.prefs),
    active: worlds.find(w => w.id === raw.active)?.id ?? worlds[0].id,
    tabs: Array.isArray(raw.tabs) ? raw.tabs.filter(isObject).slice(0, 12).map(t => {
      const game = gameLink(t.game), name = text(t.name, 40);
      return { worldId: worlds.find(w => w.id === t.worldId)?.id ?? worlds[0].id, origin: gameOrigin(t.origin), ...(game ? { game, ...(name ? { name } : {}) } : {}) };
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
  return emptyRoot();
}

/** Lê uma cópia de segurança (v0.4 ou posterior); lança erro se o ficheiro não for nosso. */
export function parseBackup(content: string): Root {
  const raw: unknown = JSON.parse(content);
  if (isObject(raw) && raw.version === 2 && Array.isArray(raw.worlds)) return sanitizeRoot(raw);
  if (isObject(raw) && raw.version === 1 && Array.isArray(raw.villages) && isObject(raw.settings)) return rootFrom(raw, raw.settings);
  throw new Error("Ficheiro não reconhecido");
}
