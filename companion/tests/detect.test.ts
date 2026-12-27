import { describe, expect, it } from "vitest";
import { READ_SCRIPT, applyDetected, parseDetected } from "../src/lib/detect";
import { emptyRoot } from "../src/lib/store";

// Imita o modelo do jogo tal como ferramentas públicas o descrevem.
const village = (name: string, x: number, y: number) => ({
  getName: () => name, getX: () => x, getY: () => y,
  getResources: () => ({ getComputed: () => ({ wood: { currentStock: 1030.7 }, clay: { currentStock: 414 }, iron: { currentStock: 761 } }) }),
  getBuildingData: () => ({ getBuildingLevel: (k: string) => ({ timber_camp: 1, clay_pit: 30, iron_mine: 1, warehouse: 1 })[k] })
});
const run = (me: unknown) => new Function("window", `return ${READ_SCRIPT}`)({ injector: { get: () => ({ getSelectedCharacter: () => me }) } });
const me = { getWorldId: () => "pt99", getWorldName: () => "Teste", getVillages: () => ({ 7: village("A01", 406, 412), 8: village("A02", 510, 500) }) };

describe("deteção de aldeias", () => {
  it("lê nome, coordenadas, recursos e produção", () => {
    const d = parseDetected(run(me))!;
    expect(d).toMatchObject({ worldId: "pt99", worldName: "Teste" });
    expect(d.villages[0]).toEqual({ name: "A01", x: 406, y: 412, stock: { wood: 1030, clay: 414, iron: 761 }, production: { wood: 150, clay: 3920, iron: 150 }, capacity: 1000 });
  });
  it("aceita só os dados simples quando faltam os métodos", () => {
    const d = parseDetected(run({ data: { world_id: "pt1", villages: { 1: { data: { name: "A", x: 1, y: 2, resources: { wood: 1, clay: 2, iron: 3 } } } } } }))!;
    expect(d.villages[0]).toMatchObject({ name: "A", x: 1, y: 2, stock: { wood: 1, clay: 2, iron: 3 }, production: null, capacity: 0 });
  });
  it("sem sessão ou com lixo não devolve nada", () => {
    expect(run(null)).toBeNull();
    expect(new Function("window", `return ${READ_SCRIPT}`)({})).toBeNull();
    for (const bad of [null, 5, "x", "{}", '{"villages":[{"x":-1,"y":5},null]}']) expect(parseDetected(bad)).toBeNull();
  });
  it("junta sem duplicar, respeita nomes teus e separa mundos", () => {
    const d = parseDetected(run(me))!;
    const first = applyDetected(emptyRoot(), "", d, 1);
    expect(first.added).toBe(2);
    expect(first.root.worlds[0]).toMatchObject({ name: "Teste", gameId: "pt99" });
    first.root.worlds[0].state.villages[0].name = "Capital";
    const again = applyDetected(first.root, first.worldId, d, 2);
    expect(again.added).toBe(0);
    expect(again.root.worlds[0].state.villages.map(v => v.name)).toEqual(["Capital", "A02"]);
    const other = applyDetected(again.root, first.worldId, { ...d, worldId: "pt113", worldName: "Outro" }, 3);
    expect(other.root.worlds.map(w => w.name)).toEqual(["Teste", "Outro"]);
    expect(applyDetected(other.root, other.worldId, d, 4).worldId).toBe(first.worldId);
  });
});
