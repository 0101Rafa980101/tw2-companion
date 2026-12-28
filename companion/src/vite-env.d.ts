/// <reference types="vite/client" />
import type { DetailedHTMLProps, HTMLAttributes } from "react";

declare global {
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
  interface Window {
    /** Só existe dentro do Electron. */
    tw2?: {
      setCloseToTray: (value: boolean) => void;
      setEstratega: (value: boolean) => void;
      setActiveView: (id: number) => void;
      setOptions: (value: { resume: boolean; summary: boolean; summaryHour: number; autostart: boolean }) => void;
      discordStatus: () => Promise<boolean>;
      discordSet: (url: string | null) => Promise<boolean>;
      discordTest: () => Promise<boolean>;
      openCopies: () => void;
      previous: () => Promise<{ app: string | null; estratega: string | null; script: string } | null>;
      goBack: (kind: "app" | "estratega") => Promise<boolean>;
      onWorld: (callback: (world: { id: number; name: string }) => void) => () => void;
      /** Versão nova pronta a instalar, ou null. */
      checkUpdate: () => Promise<string | null>;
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
