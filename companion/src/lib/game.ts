// Regras e números do Tribal Wars 2. Funções puras, sem dependências da interface.
// Unidades: https://support.innogames.com/kb/TribalWars2/pt_PT/1537 (consultado em dezembro de 2026)

import { BUILDING_LEVELS } from "./buildings";

export type UnitId =
  | "spear" | "sword" | "axe" | "archer" | "light" | "mounted" | "heavy"
  | "ram" | "catapult" | "berserker" | "trebuchet" | "noble" | "paladin";

export type Unit = {
  id: UnitId; name: string; role: "Defesa" | "Ataque" | "Especial";
  wood: number; clay: number; iron: number; food: number;
  attack: number; def: number; defCav: number; defArcher: number;
  /** Recursos que cada unidade consegue saquear. */
  load: number;
  /** Minutos por campo com velocidade 1. */
  speed: number;
  /** Segundos de recrutamento base. */
  build: number;
};

const u = (
  id: UnitId, name: string, role: Unit["role"], wood: number, clay: number, iron: number, food: number,
  attack: number, def: number, defCav: number, defArcher: number, load: number, speed: number, build: number
): Unit => ({ id, name, role, wood, clay, iron, food, attack, def, defCav, defArcher, load, speed, build });

export const UNITS: Unit[] = [
  u("spear", "Lanceiro", "Defesa", 50, 30, 20, 1, 10, 25, 45, 10, 25, 14, 90),
  u("sword", "Espadachim", "Defesa", 30, 30, 70, 1, 25, 55, 5, 30, 15, 18, 120),
  u("axe", "Viking", "Ataque", 60, 30, 40, 1, 45, 10, 5, 10, 20, 14, 150),
  u("archer", "Arqueiro", "Defesa", 80, 30, 60, 1, 25, 10, 30, 60, 10, 14, 180),
  u("light", "Cavalaria Leve", "Ataque", 125, 100, 250, 4, 130, 30, 40, 30, 50, 8, 360),
  u("mounted", "Arqueiro Montado", "Ataque", 250, 200, 100, 5, 150, 40, 30, 50, 50, 8, 450),
  u("heavy", "Cavalaria Pesada", "Defesa", 200, 150, 600, 6, 150, 200, 160, 180, 50, 9, 600),
  u("ram", "Aríete", "Ataque", 300, 200, 200, 5, 2, 20, 50, 20, 0, 24, 480),
  u("catapult", "Catapulta", "Ataque", 320, 400, 100, 8, 100, 100, 50, 100, 0, 24, 450),
  u("berserker", "Berserker", "Especial", 1200, 1200, 2400, 8, 100, 100, 50, 100, 0, 14, 1200),
  u("trebuchet", "Trabuco", "Especial", 4000, 2000, 2000, 10, 30, 200, 250, 200, 0, 50, 1200),
  u("noble", "Nobre", "Especial", 40000, 50000, 50000, 100, 30, 100, 50, 100, 0, 35, 10800),
  u("paladin", "Paladino", "Especial", 0, 0, 0, 1, 150, 250, 400, 150, 100, 8, 21600)
];
export const UNIT = Object.fromEntries(UNITS.map(x => [x.id, x])) as Record<UnitId, Unit>;

export const BUILDINGS = Object.entries(BUILDING_LEVELS).map(([name, levels]) => ({ name, max: levels.length }));
export const maxLevel = (building: string) => BUILDING_LEVELS[building]?.length ?? 30;
export function buildingCost(building: string, level: number) {
  const l = BUILDING_LEVELS[building]?.[level - 1];
  return l ? { wood: l[0], clay: l[1], iron: l[2], food: l[3], seconds: l[4] } : null;
}

export type Point = { x: number; y: number };
export type Army = Partial<Record<UnitId, number>>;
export type DistanceMode = "hex" | "square";
export type Speeds = { worldSpeed: number; unitSpeed: number };

const validCoord = (n: number) => Number.isInteger(n) && n >= 0 && n <= 999;

export function parseCoords(text: string): Point | null {
  const match = /^\D*(\d{1,3})\s*[|,;/\s]\s*(\d{1,3})\D*$/.exec(text.trim());
  if (!match) return null;
  const point = { x: Number(match[1]), y: Number(match[2]) };
  return validCoord(point.x) && validCoord(point.y) ? point : null;
}

/** Extrai todas as coordenadas «xxx|yyy» de um texto colado, sem repetições. */
export function extractCoords(text: string): Point[] {
  const found = new Map<string, Point>();
  for (const m of text.matchAll(/(?<!\d)(\d{1,3})\s*\|\s*(\d{1,3})(?!\d)/g)) {
    const p = { x: Number(m[1]), y: Number(m[2]) };
    found.set(coords(p), p);
  }
  return [...found.values()];
}

export const coords = (p: Point) => `${p.x}|${p.y}`;
export const samePoint = (a: Point, b: Point) => a.x === b.x && a.y === b.y;

/** Posição visual no mapa: as linhas ímpares estão deslocadas meio campo. */
export function toPlane(p: Point, mode: DistanceMode): Point {
  return mode === "hex" ? { x: p.x + (p.y % 2) / 2, y: p.y * Math.sqrt(0.75) } : p;
}

export function distance(a: Point, b: Point, mode: DistanceMode = "hex"): number {
  const p = toPlane(a, mode);
  const q = toPlane(b, mode);
  return Math.hypot(p.x - q.x, p.y - q.y);
}

/** Duração em ms. O jogo corta os segundos incompletos, não arredonda. */
export function travelMs(fields: number, minutesPerField: number, s: Speeds): number {
  return Math.floor((fields * minutesPerField * 60) / (s.worldSpeed * s.unitSpeed) + 1e-6) * 1000;
}

/** Ida de um ataque a uma aldeia bárbara: o jogo acelera todas as unidades, menos o Nobre. */
export function barbarianMs(fields: number, army: Army, s: Speeds & { barbarianSpeed: number }): number {
  return Math.max(0, ...armyEntries(army).map(({ unit }) => travelMs(fields, unit.speed / (unit.id === "noble" ? 1 : s.barbarianSpeed), s)));
}

export const armyEntries = (army: Army) =>
  UNITS.filter(x => (army[x.id] ?? 0) > 0).map(x => ({ unit: x, count: army[x.id]! }));

/** Uma coluna marcha à velocidade da unidade mais lenta. */
export function slowest(army: Army): Unit | null {
  return armyEntries(army).reduce<Unit | null>((s, e) => (!s || e.unit.speed > s.speed ? e.unit : s), null);
}

export function armyTotals(army: Army) {
  const t = { count: 0, wood: 0, clay: 0, iron: 0, food: 0, attack: 0, def: 0, defCav: 0, defArcher: 0, load: 0, build: 0 };
  for (const { unit, count } of armyEntries(army)) {
    t.count += count;
    for (const k of ["wood", "clay", "iron", "food", "attack", "def", "defCav", "defArcher", "load", "build"] as const) t[k] += unit[k] * count;
  }
  return t;
}

export const armyText = (army: Army) =>
  armyEntries(army).map(e => `${e.count.toLocaleString("pt-PT")} ${e.unit.name}`).join(", ") || "Sem tropas definidas";

/**
 * Unidades que podem ser a mais lenta de um ataque: a viagem completa nunca pode
 * demorar menos do que o tempo que ainda faltava quando o ataque foi visto.
 * A primeira é a que encaixa mais de perto.
 */
export function possibleUnits(fields: number, remainingMs: number, s: Speeds): { unit: Unit; ms: number }[] {
  return UNITS.map(unit => ({ unit, ms: travelMs(fields, unit.speed, s) }))
    .filter(e => e.ms + 1000 >= remainingMs)
    .sort((a, b) => a.ms - b.ms);
}

export type Resources = { wood: number; clay: number; iron: number };
export const RESOURCES = [["wood", "Madeira"], ["clay", "Argila"], ["iron", "Ferro"]] as const;
export type ResourceId = keyof Resources;

/** Trocas 1:1 para igualar os três recursos. */
export function balance(have: Resources, merchantCapacity: number) {
  const total = have.wood + have.clay + have.iron;
  const target = Math.floor(total / 3);
  const over = RESOURCES.map(([id]) => ({ id, n: have[id] - target })).filter(r => r.n > 0);
  const under = RESOURCES.map(([id]) => ({ id, n: target - have[id] })).filter(r => r.n > 0);
  const trades: { give: ResourceId; get: ResourceId; amount: number; merchants: number }[] = [];
  for (const need of under) {
    for (const extra of over) {
      const amount = Math.min(need.n, extra.n);
      if (amount <= 0) continue;
      trades.push({ give: extra.id, get: need.id, amount, merchants: Math.ceil(amount / merchantCapacity) });
      need.n -= amount;
      extra.n -= amount;
    }
  }
  return { target, trades };
}
