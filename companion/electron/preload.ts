import { contextBridge, ipcRenderer } from "electron";
import type { IpcRendererEvent } from "electron";
import type { Notices } from "./notices";
import type { PhoneStatus } from "./remote";

/** Subscreve um canal e devolve a função que cancela. */
function on<T>(channel: string, callback: (value: T) => void) {
  const listener = (_event: IpcRendererEvent, value: T) => callback(value);
  ipcRenderer.on(channel, listener);
  return () => { ipcRenderer.removeListener(channel, listener); };
}

contextBridge.exposeInMainWorld("tw2", {
  setCloseToTray: (value: boolean) => ipcRenderer.send("app:close-to-tray", value),
  setActiveView: (id: number) => ipcRenderer.send("app:active-view", id),
  setOptions: (value: unknown) => ipcRenderer.send("app:options", value),
  discordStatus: () => ipcRenderer.invoke("discord:status") as Promise<boolean>,
  discordSet: (url: string | null) => ipcRenderer.invoke("discord:set", url) as Promise<boolean>,
  discordTest: () => ipcRenderer.invoke("discord:test") as Promise<boolean>,
  phoneStatus: () => ipcRenderer.invoke("phone:status") as Promise<PhoneStatus | null>,
  phoneRenew: () => ipcRenderer.invoke("phone:renew") as Promise<PhoneStatus | null>,
  phoneSend: () => ipcRenderer.invoke("phone:send") as Promise<boolean>,
  phoneOff: () => ipcRenderer.invoke("phone:off") as Promise<PhoneStatus | null>,
  notices: () => ipcRenderer.invoke("notices:get") as Promise<Notices | null>,
  readNotices: () => ipcRenderer.send("notices:read"),
  clearNotices: () => ipcRenderer.send("notices:clear"),
  onNotices: (callback: (notices: Notices) => void) => on("notices", callback),
  status: () => ipcRenderer.invoke("status:get") as Promise<unknown>,
  onStatus: (callback: (worlds: unknown) => void) => on("status", callback),
  stopAll: () => ipcRenderer.invoke("status:stop") as Promise<void>,
  onAlarm: (callback: (alarm: { world: string; title: string; body: string }) => void) => on("alarm", callback),
  openCopies: () => ipcRenderer.send("app:copies"),
  previous: () => ipcRenderer.invoke("update:previous") as Promise<{ app: string | null; estratega: string | null; script: string } | null>,
  goBack: (kind: "app" | "estratega") => ipcRenderer.invoke("update:back", kind) as Promise<boolean>,
  onWorld: (callback: (world: { id: number; name: string }) => void) => on("world", callback),
  setEstratega: (value: boolean) => ipcRenderer.send("app:estratega", value),
  checkUpdate: () => ipcRenderer.invoke("update:check") as Promise<{ version: string | null; ok: boolean } | null>,
  onUpdateProgress: (callback: (progress: { version: string; percent: number } | null) => void) => on("update-progress", callback),
  unattended: (id: number) => ipcRenderer.invoke("app:unattended", id) as Promise<boolean>,
  sessionLost: (id: number) => ipcRenderer.send("app:session-lost", id),
  installUpdate: () => ipcRenderer.invoke("update:install") as Promise<boolean>,
  onUpdate: (callback: (version: string) => void) => on("update", callback)
});
