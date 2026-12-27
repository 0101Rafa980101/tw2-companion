import { describe, expect, it } from "vitest";
import { completeStep, currentStep, quickSteps } from "../src/lib/quick";
import type { Step } from "../src/lib/quick";
import { NO_RESOURCES, emptyState } from "../src/lib/store";
import type { State } from "../src/lib/store";
import { HOUR, MINUTE } from "../src/lib/time";

const NOW = new Date(2026, 11, 23, 12).getTime();
const home = { x: 500, y: 500 };
const input = { ms: null, amount: 0, origin: home };
const base = (): State => {
  const s = emptyState();
  s.villages.push({ id: "v", name: "R01", ...home, production: NO_RESOURCES, capacity: 0 });
  return s;
};
const target = (id: string, x: number) => ({ id, x, y: 500, name: id, note: "", army: { light: 5 } });
const command = (id: string, launch: number, player = "") => ({ id, type: "attack" as const, from: home, to: { x: 510, y: 500 }, army: { ram: 1 }, travel: HOUR, arriveAt: launch + HOUR, note: "", sent: false, player });
const done = (s: State, step: Step, extra = {}) => completeStep(s, step, { ...input, ...extra }, NOW)!;

describe("modo rápido", () => {
  it("farm: do mais perto para o mais longe, regista regresso e volta a aparecer depois", () => {
    let s = base();
    s.targets.push(target("longe", 520), target("perto", 502));
    const [first, second] = quickSteps(s, "farm", home, NOW);
    expect([first.id, first.copy, second.id]).toEqual(["perto", "502|500", "longe"]);
    s = done(s, first).state;
    const back = s.targets.find(t => t.id === "perto")!.returnAt!;
    expect(back).toBeGreaterThan(NOW);
    expect(quickSteps(s, "farm", home, NOW + 1).map(x => x.id)).toEqual(["longe"]);
    const again = quickSteps(s, "farm", home, back).find(x => x.id === "perto")!;
    expect(again.key).not.toBe(first.key);
  });
  it("comandos: ordem de envio, sem os dos aliados; a ronda só leva os próximos", () => {
    const s = base();
    s.commands.push(command("tarde", NOW + 3 * HOUR), command("ja", NOW + MINUTE), command("aliado", NOW, "Ana"));
    expect(quickSteps(s, "commands", home, NOW).map(x => x.id)).toEqual(["ja", "tarde"]);
    expect(quickSteps(s, "all", home, NOW).map(x => x.id)).toEqual(["ja"]);
    expect(done(s, quickSteps(s, "commands", home, NOW)[0]).state.commands.find(c => c.id === "ja")!.sent).toBe(true);
  });
  it("construção: uma por aldeia, com ou sem tempo", () => {
    const s = base();
    for (const level of [1, 2]) s.tasks.push({ id: `m${level}`, building: "Muralha", level, villageId: "v", done: false });
    const steps = quickSteps(s, "builder", home, NOW);
    expect(steps.map(x => x.id)).toEqual(["m1"]);
    expect(quickSteps(done(s, steps[0], { ms: HOUR }).state, "builder", home, NOW)).toEqual([]);
    expect(quickSteps(done(s, steps[0]).state, "builder", home, NOW).map(x => x.id)).toEqual(["m2"]);
    const later = done(s, steps[0], { ms: HOUR }).state;
    expect(quickSteps(later, "builder", home, NOW + HOUR).map(x => x.kind)).toEqual(["built"]);
  });
  it("recrutamento: soma a quantidade sem passar do objetivo", () => {
    const s = base();
    s.recruits.push({ id: "r", villageId: "v", unit: "spear", goal: 100, have: 40 });
    const [step] = quickSteps(s, "recruiter", home, NOW);
    expect(step.amount).toBe(60);
    expect(done(s, step, { amount: 25 }).state.recruits[0].have).toBe(65);
    expect(done(s, step, { amount: 999 }).state.recruits[0].have).toBe(100);
    const timed = done(s, step, { amount: 60, ms: HOUR }).state;
    expect(timed.recruits[0]).toMatchObject({ have: 40, endsAt: NOW + HOUR });
    expect(done(timed, quickSteps(timed, "recruiter", home, NOW + HOUR)[0], { amount: 60 }).state.recruits[0]).toMatchObject({ have: 100, endsAt: undefined });
  });
  it("anular repõe só o elemento, sem perder o que mudou depois", () => {
    const s = base();
    s.targets.push(target("a", 502), target("b", 503));
    const r = done(s, quickSteps(s, "farm", home, NOW)[0]);
    const later = { ...r.state, notes: "novo", targets: r.state.targets.map(t => (t.id === "b" ? { ...t, note: "x" } : t)) };
    const back = r.undo(later);
    expect(back.targets[0]).toEqual(s.targets[0]);
    expect([back.notes, back.targets[1].note]).toEqual(["novo", "x"]);
  });
  it("o passo em curso não muda quando aparece outro mais urgente", () => {
    const s = base();
    s.targets.push(target("a", 502));
    const farm = quickSteps(s, "all", home, NOW)[0];
    s.commands.push(command("c", NOW + MINUTE));
    const steps = quickSteps(s, "all", home, NOW);
    expect(steps[0].id).toBe("c");
    expect(currentStep(steps, new Set(), farm.key)?.id).toBe("a");
    expect(currentStep(steps, new Set([farm.key]), farm.key)?.id).toBe("c");
    expect(currentStep(steps, new Set(steps.map(x => x.key)), null)).toBeNull();
  });
  it("elemento apagado entretanto não rebenta", () => {
    const s = base();
    s.targets.push(target("a", 502));
    expect(completeStep(base(), quickSteps(s, "farm", home, NOW)[0], input, NOW)).toBeNull();
  });
});
