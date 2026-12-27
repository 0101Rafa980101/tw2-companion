import { contextBridge, ipcRenderer } from "electron";
import type { IpcRendererEvent } from "electron";

/** Subscreve um canal e devolve a função que cancela. */
function on<T>(channel: string, callback: (value: T) => void) {
  const listener = (_event: IpcRendererEvent, value: T) => callback(value);
  ipcRenderer.on(channel, listener);
  return () => { ipcRenderer.removeListener(channel, listener); };
}

contextBridge.exposeInMainWorld("tw2", {
  notify: (title: string, body: string) => ipcRenderer.send("app:notify", title, body),
  setCloseToTray: (value: boolean) => ipcRenderer.send("app:close-to-tray", value),
  setOptions: (value: unknown) => ipcRenderer.send("app:options", value),
  discordStatus: () => ipcRenderer.invoke("discord:status") as Promise<boolean>,
  discordSet: (url: string | null) => ipcRenderer.invoke("discord:set", url) as Promise<boolean>,
  discordTest: () => ipcRenderer.invoke("discord:test") as Promise<boolean>,
  openCopies: () => ipcRenderer.send("app:copies"),
  previous: () => ipcRenderer.invoke("update:previous") as Promise<{ app: string | null; estratega: string | null; script: string } | null>,
  goBack: (kind: "app" | "estratega") => ipcRenderer.invoke("update:back", kind) as Promise<boolean>,
  onWorld: (callback: (world: { id: number; name: string }) => void) => on("world", callback),
  setEstratega: (value: boolean) => ipcRenderer.send("app:estratega", value),
  setQuick: (value: boolean) => ipcRenderer.send("app:quick", value),
  copy: (text: string) => ipcRenderer.invoke("app:copy", text) as Promise<boolean>,
  onQuick: (callback: (action: string) => void) => on("quick", callback),
  checkUpdate: () => ipcRenderer.invoke("update:check") as Promise<string | null>,
  installUpdate: () => ipcRenderer.invoke("update:install") as Promise<boolean>,
  onUpdate: (callback: (version: string) => void) => on("update", callback),
  openWindow: (kind: string) => ipcRenderer.send("window:open", kind),
  showMain: (panel?: string) => ipcRenderer.send("window:main", panel),
  push: (json: string) => ipcRenderer.send("state:push", json),
  lastState: () => ipcRenderer.invoke("state:last") as Promise<string | null>,
  onState: (callback: (json: string) => void) => on("state", callback),
  onShortcut: (callback: (digit: number) => void) => on("shortcut", callback),
  onPanel: (callback: (panel: string) => void) => on("panel", callback)
});
