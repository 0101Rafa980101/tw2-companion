// Conversa com a Estratega TW2 dentro do jogo: o que está ligado, avisos, cópias e resumo do dia.
import fs from "node:fs";
import path from "node:path";

export type Status = { world: { id: string; name: string }; running: { label: string; name: string }[]; paused: string[]; events: GameEvent[]; /** Segundos sem ligação ao jogo. */ offline: number; /** Foi o servidor que a fechou. */ kicked: boolean };
export type GameEvent = { type: "attack" | "full" | "stopped"; noble: boolean; title: string; body: string };
export type Summary = { points: number; pointsChange: number | null; troopsChange: number | null; farm: number; built: number };
export type LiveVillage = {
  name: string; x: number; y: number; points: number; ready: boolean; storage: number; resources: number[]; food: number; troops: number;
  jobs: { name: string; level: number; time: number }[]; next: string;
};
/** O que o telemóvel mostra de um mundo. Os tempos são quanto falta, em milissegundos. */
export type Live = {
  farm: number; attacksTotal: number; commandsTotal: number; commandsRunning: boolean; villages: LiveVillage[];
  attacks: { noble: boolean; unit: string; player: string; origin: string; target: string; time: number }[];
  commands: { type: string; origin: string; target: string; time: number; arrive: number }[];
};
export type LiveWorld = { world: string; running: string[]; paused: number; offline: number; live: Live | null };
export type Options = { resume: boolean; summary: boolean; summaryHour: number };
/** O que o bridge precisa de um separador do jogo. */
export type Page = { id: number; executeJavaScript: (code: string) => Promise<unknown>; isDestroyed: () => boolean };
type Saved = Record<string, { labels: string[]; summary?: string; backup?: string }>;

const LABEL = /^[\w ]{1,40}$/;
const text = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/[\u0000-\u0009\u000b-\u001f]/g, "").slice(0, max) : "");
const obj = (v: unknown) => (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
const list = (v: unknown) => (Array.isArray(v) ? v.slice(0, 40) : []) as unknown[];
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? Math.round(v) : null);

/** A página é do jogo: nada do que vem de lá entra sem ser verificado. */
export function readStatus(raw: unknown): Status | null {
  if (typeof raw !== "string" || raw.length > 200_000) return null;
  try {
    const r = obj(JSON.parse(raw)), world = obj(r.world), id = text(world.id, 20);
    if (!/^\w{1,20}$/.test(id)) return null;
    return {
      world: { id, name: text(world.name, 40) || id },
      running: list(r.running).map(obj).filter(x => typeof x.label === "string" && LABEL.test(x.label)).map(x => ({ label: x.label as string, name: text(x.name, 40) || (x.label as string) })),
      paused: list(r.paused).filter((x): x is string => typeof x === "string" && LABEL.test(x)),
      events: list(r.events).map(obj).map((e): GameEvent => ({ type: e.type === "full" || e.type === "stopped" ? e.type : "attack", noble: e.noble === true, title: text(e.title, 120), body: text(e.body, 300) })).filter(e => e.title),
      offline: Math.max(0, num(r.offline) ?? 0), kicked: r.kicked === true
    };
  } catch {
    return null;
  }
}

export function readLive(raw: unknown): Live | null {
  if (typeof raw !== "string" || raw.length > 2_000_000) return null;
  try {
    const r = obj(JSON.parse(raw)), n = (v: unknown) => num(v) ?? 0, items = (v: unknown, max: number) => (Array.isArray(v) ? v.slice(0, max) : []).map(obj);
    if (!Array.isArray(r.villages)) return null;
    return {
      farm: n(r.farm), attacksTotal: n(r.attacksTotal), commandsTotal: n(r.commandsTotal), commandsRunning: r.commandsRunning === true,
      attacks: items(r.attacks, 30).map(a => ({ noble: a.noble === true, unit: text(a.unit, 40), player: text(a.player, 60), origin: text(a.origin, 80), target: text(a.target, 80), time: n(a.time) })),
      commands: items(r.commands, 30).map(a => ({ type: text(a.type, 20), origin: text(a.origin, 80), target: text(a.target, 80), time: n(a.time), arrive: n(a.arrive) })),
      villages: items(r.villages, 500).map(v => ({
        name: text(v.name, 60), x: n(v.x), y: n(v.y), points: n(v.points), ready: v.ready === true, storage: n(v.storage), food: n(v.food), troops: n(v.troops), next: text(v.next, 40),
        resources: [0, 1, 2].map(i => n(Array.isArray(v.resources) ? (v.resources as unknown[])[i] : 0)),
        jobs: items(v.jobs, 10).map(j => ({ name: text(j.name, 40), level: n(j.level), time: n(j.time) }))
      }))
    };
  } catch {
    return null;
  }
}

export function summaryText(s: Summary): string {
  const n = (v: number) => v.toLocaleString("pt-PT"), signed = (v: number) => `${v > 0 ? "+" : ""}${n(v)}`;
  return [
    `Farm nas últimas 24 h: ${n(s.farm)} recursos`,
    `Construções: ${n(s.built)}`,
    `Pontos: ${n(s.points)}${s.pointsChange === null ? "" : ` (${signed(s.pointsChange)} desde a véspera)`}`,
    ...(s.troopsChange === null ? [] : [`Tropas: ${signed(s.troopsChange)} em aprovisionamento desde a véspera`])
  ].join("\n");
}

const dayOf = (d: Date) => [d.getFullYear(), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join("-");
const BACKUPS = 14;

type Config = {
  dir: string; options: () => Options; now?: () => Date;
  onStatus: () => void; onEvent: (world: string, event: GameEvent) => void; onConnection: (contentsId: number, offline: number, kicked: boolean) => void; onSummary: (world: string, text: string) => void;
  onWorld: (contentsId: number, name: string) => void; onResumed: (world: string, names: string[]) => void;
};

export function createBridge(c: Config) {
  const file = path.join(c.dir, "estratega-estado.json");
  const now = c.now ?? (() => new Date());
  const pages = new Map<number, { page: Page; key: string; status: Status | null; resumed: boolean; busy: boolean }>();
  let saved: Saved = {};
  try {
    for (const [key, v] of Object.entries(obj(JSON.parse(fs.readFileSync(file, "utf8"))))) {
      const e = obj(v);
      saved[key] = { labels: list(e.labels).filter((x): x is string => typeof x === "string" && LABEL.test(x)), summary: text(e.summary, 10), backup: text(e.backup, 10) };
    }
  } catch { saved = {}; }
  const save = () => {
    try { fs.mkdirSync(c.dir, { recursive: true }); fs.writeFileSync(`${file}.tmp`, JSON.stringify(saved)); fs.renameSync(`${file}.tmp`, file); } catch (e) { console.error("Estado:", e); }
  };
  const ask = async (page: Page, call: string) => page.executeJavaScript(`window.estrategaTW2 ? JSON.stringify(window.estrategaTW2.${call}) ?? "null" : null`);

  function writeBackup(world: string, day: string, data: string) {
    const dir = path.join(c.dir, "copias");
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, `${world}-${day}.json`), data);
    const old = fs.readdirSync(dir).filter(f => f.startsWith(`${world}-`) && /-\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort().slice(0, -BACKUPS);
    for (const f of old) fs.rmSync(path.join(dir, f));
  }

  async function daily(page: Page, status: Status, entry: Saved[string]) {
    const date = now(), day = dayOf(date), { summary, summaryHour } = c.options();
    if (entry.backup !== day) {
      const raw = await ask(page, "backup()");
      // backup() já devolve texto JSON, por isso vem embrulhado duas vezes.
      const data: unknown = typeof raw === "string" ? JSON.parse(raw) : null;
      if (typeof data === "string" && data.length < 5_000_000) { writeBackup(status.world.id, day, data); entry.backup = day; save(); }
    }
    if (summary && date.getHours() >= summaryHour && entry.summary !== day) {
      const raw = await ask(page, "getSummary()"), s = obj(typeof raw === "string" ? JSON.parse(raw) : null);
      if (num(s.points) === null) return;
      entry.summary = day; save();
      c.onSummary(status.world.name, summaryText({ points: num(s.points)!, pointsChange: num(s.pointsChange), troopsChange: num(s.troopsChange), farm: num(s.farm) ?? 0, built: num(s.built) ?? 0 }));
    }
  }

  async function poll(id: number) {
    const p = pages.get(id);
    if (!p || p.busy) return;
    if (p.page.isDestroyed()) { pages.delete(id); c.onStatus(); return; }
    p.busy = true;
    try {
      const status = readStatus(await ask(p.page, "poll()"));
      // Ainda a carregar, ou o separador mudou de página entretanto.
      if (!status || pages.get(id) !== p) return;
      const entry = saved[p.key] ??= { labels: [] };
      if (!p.resumed) {
        p.resumed = true;
        c.onWorld(id, status.world.name);
        const labels = entry.labels;
        if (c.options().resume && labels.length) {
          const raw = await ask(p.page, `resume(${JSON.stringify(labels)})`);
          const started = list(typeof raw === "string" ? JSON.parse(raw) : []).filter((x): x is string => typeof x === "string");
          if (started.length) c.onResumed(status.world.name, started);
          // Lê outra vez, já com tudo ligado.
          const again = readStatus(await ask(p.page, "poll()"));
          if (again) { again.events.unshift(...status.events); Object.assign(status, again); }
        }
      }
      const labels = [...new Set([...status.running.map(r => r.label), ...status.paused])].sort();
      if (labels.join() !== entry.labels.join()) { entry.labels = labels; save(); }
      const changed = JSON.stringify(p.status?.running) !== JSON.stringify(status.running);
      p.status = status;
      if (changed) c.onStatus();
      for (const e of status.events) c.onEvent(status.world.name, e);
      c.onConnection(id, status.offline, status.kicked);
      await daily(p.page, status, entry);
    } catch (e) {
      // A página pode ter sido recarregada a meio da pergunta.
      console.error("Estratega TW2:", e instanceof Error ? e.message : e);
    } finally {
      p.busy = false;
    }
  }

  let live: { at: number; worlds: Promise<LiveWorld[]> } | null = null;
  const readWorlds = () => Promise.all([...pages.values()].flatMap(p => (p.status && !p.page.isDestroyed() ? [(async (s: Status) => {
    let timer: NodeJS.Timeout | undefined;
    // Um separador bloqueado não responde: o telemóvel não pode ficar à espera dele.
    const raw = await Promise.race([ask(p.page, "getLive()").catch(() => null), new Promise(r => { timer = setTimeout(r, 4000, null); })]);
    clearTimeout(timer);
    return { world: s.world.name, running: s.running.map(r => r.name), paused: s.paused.length, offline: s.offline, live: readLive(raw) };
  })(p.status)] : [])));

  return {
    /** Para o telemóvel. Com vários telemóveis abertos, o jogo só é perguntado uma vez. */
    live(): Promise<LiveWorld[]> {
      const at = now().getTime();
      if (!live || Math.abs(at - live.at) > 3000) live = { at, worlds: readWorlds() };
      return live.worlds;
    },
    track(page: Page, key: string) { pages.set(page.id, { page, key, status: null, resumed: false, busy: false }); },
    untrack(id: number) { if (pages.delete(id)) c.onStatus(); },
    poll: () => Promise.all([...pages.keys()].map(poll)),
    worldOf: (id: number) => pages.get(id)?.status?.world.name,
    /** Mundos abertos e o que trabalha em cada um. */
    summary: () => [...pages.values()].flatMap(p => (p.status ? [{ world: p.status.world.name, running: p.status.running.map(r => r.name) }] : [])),
    async stopAll() {
      await Promise.all([...pages.values()].map(p => ask(p.page, "stopAll()").catch(() => null)));
      await this.poll();
      live = null;
    }
  };
}
