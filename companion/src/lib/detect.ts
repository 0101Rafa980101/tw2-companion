// Deteção das tuas aldeias. Só lê o que a página do jogo já tem em memória: não envia pedidos nem comandos.
import { BUILDING_LEVELS } from "./buildings";
import { samePoint } from "./game";
import type { Resources } from "./game";
import { NO_RESOURCES, newWorld, uid } from "./store";
import type { Root, Village, World } from "./store";

/** Corre dentro da página do jogo e devolve JSON, ou null se ainda não houver sessão num mundo. */
export const READ_SCRIPT = `(() => {
  try {
    const attempt = f => { try { const v = f(); return v === undefined ? null : v; } catch { return null; } };
    const injector = window.injector || attempt(() => angular.element(document.body).injector());
    const model = injector && attempt(() => injector.get("modelDataService"));
    const me = model && attempt(() => model.getSelectedCharacter());
    if (!me) return null;
    const raw = attempt(() => me.getVillages()) || (me.data && me.data.villages) || {};
    const list = (Array.isArray(raw) ? raw : Object.values(raw)).filter(Boolean);
    const level = (v, key) => {
      const l = attempt(() => v.getBuildingData().getBuildingLevel(key));
      if (l !== null) return Number(l);
      const b = attempt(() => (v.data.buildings || v.buildingData.data)[key]);
      return b === null ? null : Number(b && typeof b === "object" ? b.level : b);
    };
    const stock = (v, key) => {
      const c = attempt(() => v.getResources().getComputed()[key]);
      const n = c && typeof c === "object" ? c.currentStock : c;
      return Number(n !== null && n !== undefined ? n : attempt(() => v.data.resources[key]));
    };
    return JSON.stringify({
      worldId: String(attempt(() => me.getWorldId()) || (me.data && (me.data.world_id || me.data.worldId)) || new URLSearchParams(window.location ? window.location.search : "").get("world") || ""),
      worldName: String(attempt(() => me.getWorldName()) || (me.data && (me.data.world_name || me.data.worldName)) || ""),
      villages: list.map(v => {
        const d = v.data || v;
        return {
          name: attempt(() => v.getName()) || d.name, x: Number(attempt(() => v.getX()) ?? d.x), y: Number(attempt(() => v.getY()) ?? d.y),
          stock: { wood: stock(v, "wood"), clay: stock(v, "clay"), iron: stock(v, "iron") },
          levels: { wood: level(v, "timber_camp"), clay: level(v, "clay_pit"), iron: level(v, "iron_mine"), storage: level(v, "warehouse") }
        };
      })
    });
  } catch { return null; }
})()`;

export type Detected = { worldId: string; worldName: string; villages: { name: string; x: number; y: number; stock: Resources | null; production: Resources | null; capacity: number }[] };

const extra = (building: string, level: unknown) => (typeof level === "number" && level >= 1 ? BUILDING_LEVELS[building]?.[level - 1]?.[5] ?? 0 : 0);

/** O resultado vem de uma página externa: valida tudo. */
export function parseDetected(json: unknown): Detected | null {
  if (typeof json !== "string" || json.length > 5_000_000) return null;
  try {
    const raw = JSON.parse(json);
    if (!raw || !Array.isArray(raw.villages)) return null;
    const villages = raw.villages.slice(0, 3000).flatMap((v: Record<string, any> | null) => {
      const ok = (n: unknown) => typeof n === "number" && Number.isInteger(n) && n >= 0 && n <= 999;
      if (!v || !ok(v.x) || !ok(v.y)) return [];
      const s = v.stock ?? {}, l = v.levels ?? {};
      const amount = (n: unknown) => typeof n === "number" && Number.isFinite(n) && n >= 0 && n < 1e9;
      const production = { wood: extra("Bosque", l.wood), clay: extra("Poço de Argila", l.clay), iron: extra("Mina de Ferro", l.iron) };
      return [{
        name: typeof v.name === "string" && v.name ? v.name.slice(0, 60) : "Aldeia", x: v.x, y: v.y,
        stock: amount(s.wood) && amount(s.clay) && amount(s.iron) ? { wood: Math.floor(s.wood), clay: Math.floor(s.clay), iron: Math.floor(s.iron) } : null,
        production: production.wood || production.clay || production.iron ? production : null,
        capacity: extra("Armazém", l.storage)
      }];
    });
    const label = (s: unknown) => (typeof s === "string" ? s.slice(0, 40) : "");
    return villages.length ? { worldId: label(raw.worldId), worldName: label(raw.worldName), villages } : null;
  } catch {
    return null;
  }
}

/** Junta o que foi detetado ao mundo certo. Nunca apaga aldeias nem muda nomes que tenhas escolhido. */
export function applyDetected(root: Root, tabWorldId: string, d: Detected, now: number): { root: Root; worldId: string; added: number } {
  let worlds = root.worlds;
  let world = (d.worldId && worlds.find(w => w.gameId === d.worldId)) || worlds.find(w => w.id === tabWorldId) || worlds[0];
  // O separador entrou num mundo diferente do que estava associado: cria outro em vez de misturar aldeias.
  if (d.worldId && world.gameId && world.gameId !== d.worldId) {
    world = newWorld(d.worldName || d.worldId);
    worlds = [...worlds, world];
  }
  let added = 0;
  const villages: Village[] = [...world.state.villages];
  for (const v of d.villages) {
    const i = villages.findIndex(o => samePoint(o, v));
    const known = i >= 0 ? villages[i] : null;
    const next: Village = {
      id: known?.id ?? uid(), name: known?.name ?? v.name, x: v.x, y: v.y,
      stock: v.stock ? { ...v.stock, at: now } : known?.stock, production: v.production ?? known?.production ?? NO_RESOURCES, capacity: v.capacity || known?.capacity || 0
    };
    if (known) villages[i] = next; else { villages.push(next); added++; }
  }
  const updated: World = {
    ...world, gameId: d.worldId || world.gameId, name: /^Mundo \d+$/.test(world.name) && (d.worldName || d.worldId) ? d.worldName || d.worldId : world.name,
    state: { ...world.state, villages }
  };
  return { root: { ...root, worlds: worlds.map(w => (w.id === world.id ? updated : w)) }, worldId: world.id, added };
}
