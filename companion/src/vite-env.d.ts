/// <reference types="vite/client" />
import type { DetailedHTMLProps, HTMLAttributes } from "react";

declare global {
  type PhoneStatus = { on: boolean; link: string | null; error: string | null };
  const __APP_VERSION__: string;
  interface GameWebview extends HTMLElement {
    loadURL(url: string): Promise<void>;
    getURL(): string;
    getWebContentsId(): number;
    executeJavaScript(code: string): Promise<unknown>;
    goBack(): void;
    goForward(): void;
    canGoBack(): boolean;
    canGoForward(): boolean;
    reload(): void;
    setZoomFactor(factor: number): void;
    setAudioMuted(muted: boolean): void;
  }
  type Notice = { id: number; at: number; kind: string; noble: boolean; world: string; title: string; body: string };
  type Notices = { list: Notice[]; unread: number };
  type WorldStatus = { id: number; world: string; running: string[]; attacks: number; nobles: number; arrive: number; offline: boolean };
  type GameAlarm = { world: string; title: string; body: string };
  interface Window {
    /** Só existe dentro do Electron. */
    tw2?: {
      setCloseToTray: (value: boolean) => void;
      setEstratega: (value: boolean) => void;
      setActiveView: (id: number) => void;
      setOptions: (value: Pick<import("./lib/store").Prefs, "resume" | "summary" | "summaryHour" | "autostart" | "discord" | "pc" | "quiet" | "nobleAlarm">) => void;
      notices: () => Promise<Notices | null>;
      readNotices: () => void;
      clearNotices: () => void;
      onNotices: (callback: (notices: Notices) => void) => () => void;
      status: () => Promise<WorldStatus[]>;
      onStatus: (callback: (worlds: WorldStatus[]) => void) => () => void;
      stopAll: () => Promise<void>;
      onAlarm: (callback: (alarm: GameAlarm) => void) => () => void;
      discordStatus: () => Promise<boolean>;
      discordSet: (url: string | null) => Promise<boolean>;
      discordTest: () => Promise<boolean>;
      phoneStatus: () => Promise<PhoneStatus | null>;
      /** Liga, ou troca o código se já estava ligado. */
      phoneRenew: () => Promise<PhoneStatus | null>;
      phoneSend: () => Promise<boolean>;
      phoneOff: () => Promise<PhoneStatus | null>;
      openCopies: () => void;
      previous: () => Promise<{ app: string | null; estratega: string | null; script: string } | null>;
      goBack: (kind: "app" | "estratega") => Promise<boolean>;
      onWorld: (callback: (world: { id: number; name: string }) => void) => () => void;
      /** Versão nova pronta a instalar, ou null. */
      checkUpdate: () => Promise<{ version: string | null; ok: boolean } | null>;
      onUpdateProgress: (callback: (progress: { version: string; percent: number } | null) => void) => () => void;
      /** Ninguém está a olhar, ou a aplicação acabou de recarregar o jogo sozinha. */
      unattended: (id: number) => Promise<boolean>;
      sessionLost: (id: number) => void;
      installUpdate: () => Promise<boolean>;
      onUpdate: (callback: (version: string) => void) => () => void;
    };
  }
}

declare module "react" {
  namespace JSX {
    interface IntrinsicElements {
      webview: DetailedHTMLProps<HTMLAttributes<GameWebview>, GameWebview> & { src?: string; partition?: string };
    }
  }
}

