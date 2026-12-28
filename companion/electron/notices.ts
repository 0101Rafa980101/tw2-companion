// A central de avisos: os últimos avisos de todos os mundos, guardados neste computador.
import fs from "node:fs";
import { KINDS } from "./warnings";
import type { NoticeKind } from "./warnings";

export type Notice = { id: number; at: number; kind: NoticeKind; noble: boolean; world: string; title: string; body: string };
export type Notices = { list: Notice[]; unread: number };
const LIMIT = 150;
const ALL: readonly string[] = [...KINDS, "attack", "update", "info"];
const text = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : "");

export function createNotices(c: { file: string; now?: () => number; onChange: (n: Notices) => void }) {
  const now = c.now ?? Date.now;
  let list: Notice[] = [], seen = 0;
  try {
    const raw = JSON.parse(fs.readFileSync(c.file, "utf8")) as { seen?: unknown; list?: unknown };
    seen = Number.isFinite(raw.seen) ? Number(raw.seen) : 0;
    list = (Array.isArray(raw.list) ? raw.list as Record<string, unknown>[] : []).filter(n => n && Number.isFinite(n.id) && Number.isFinite(n.at) && ALL.includes(n.kind as string)).slice(0, LIMIT)
      .map(n => ({ id: Number(n.id), at: Number(n.at), kind: n.kind as NoticeKind, noble: n.noble === true, world: text(n.world, 40), title: text(n.title, 120), body: text(n.body, 600) }));
  } catch { /* a primeira vez, ou um ficheiro estragado: começa vazia */ }
  const get = (): Notices => ({ list, unread: list.filter(n => n.id > seen).length });
  const changed = () => {
    try { fs.writeFileSync(`${c.file}.tmp`, JSON.stringify({ seen, list })); fs.renameSync(`${c.file}.tmp`, c.file); } catch (e) { console.error("Avisos:", e); }
    c.onChange(get());
  };
  return {
    get,
    /** O mais recente fica em cima. */
    add(n: Omit<Notice, "id" | "at">) {
      const id = Math.max(seen, ...list.map(x => x.id)) + 1;
      list = [{ id, at: now(), kind: n.kind, noble: n.noble, world: text(n.world, 40), title: text(n.title, 120), body: text(n.body, 600) }, ...list].slice(0, LIMIT);
      changed();
    },
    read() { const last = Math.max(seen, ...list.map(n => n.id)); if (last !== seen) { seen = last; changed(); } },
    clear() { seen = Math.max(seen, ...list.map(n => n.id)); list = []; changed(); }
  };
}
