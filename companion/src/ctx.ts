import { createContext, useContext } from "react";
import type { Army, Point } from "./lib/game";
import type { QuickMode } from "./lib/quick";
import type { CommandType, ListKey, ModuleId, Prefs, Root, State, World } from "./lib/store";

export type PanelId = ModuleId | "overview" | "operations" | "villages" | "players" | "diary" | "calculator" | "map" | "settings" | "log";
export type CommandDraft = { type?: CommandType; from?: Point; to?: Point; army?: Army; arriveAt?: number };
export type View = "main" | "panel";

export type AppContext = {
  view: View;
  root: Root;
  world: World;
  /** Dados do mundo ativo. */
  state: State;
  prefs: Prefs;
  now: number;
  setRoot: (fn: (r: Root) => Root) => void;
  setPrefs: (change: Partial<Prefs>) => void;
  update: (fn: (s: State) => State) => void;
  /** Altera um elemento de uma lista. */
  patch: <K extends ListKey>(key: K, id: string, change: Partial<State[K][number]>) => void;
  add: <K extends ListKey>(key: K, ...items: State[K][number][]) => void;
  /** Remove e oferece «Anular». */
  remove: (key: ListKey, id: string) => void;
  log: (module: ModuleId, text: string) => void;
  toast: (text: string) => void;
  copy: (text: string, done: string) => void;
  open: (panel: PanelId | null) => void;
  selectWorld: (id: string) => void;
  addWorld: () => void;
  logFilter: ModuleId | null;
  showLog: (module: ModuleId | null) => void;
  draft: CommandDraft | null;
  planCommand: (draft: CommandDraft) => void;
  startSend: (commandId: string) => void;
  startQuick: (mode: QuickMode) => void;
  /** Lê as aldeias do separador aberto. */
  detectNow: () => void;
};
export const Ctx = createContext<AppContext | null>(null);
export function useApp(): AppContext {
  const value = useContext(Ctx);
  if (!value) throw new Error("useApp fora do contexto");
  return value;
}
