import { app, BrowserWindow, clipboard, ipcMain, Menu, nativeImage, net, Notification, safeStorage, session, shell, Tray } from "electron";
import type { IpcMainEvent, IpcMainInvokeEvent, WebContents, WebPreferences } from "electron";
import fs from "node:fs";
import path from "node:path";
import { blockVersion, findUpdate, firstAttempt, isNewer, previousInstaller, runInstaller } from "./updater";
import type { Update } from "./updater";
import { createLoader } from "./estratega";
import { fetchUpdates, pickScript } from "./online";
import { createBridge } from "./bridge";
import type { Options } from "./bridge";
import { sendDiscord, validWebhook } from "./discord";

const GAME_PARTITION = "persist:tw2";
const DEV_URL = app.isPackaged ? undefined : process.env.VITE_DEV_SERVER_URL;
type PopupKind = "panel" | "mini";
let win: BrowserWindow | null = null;
const popups = new Map<PopupKind, BrowserWindow>();
let tray: Tray | null = null;
let quitting = false;
let closeToTray = true;
/** Definições > Estratega TW2 no jogo. */
const APP_ID = "app.tw2companion";
let estratega = true;
let options: Options = { resume: true, summary: true, summaryHour: 22 };
/** Só com o modo rápido aberto é que Ctrl+Enter e Ctrl+Espaço deixam de ir para o jogo. */
let quickActive = false;
/** Último estado publicado, para as janelas que abrem depois. */
let lastState: string | null = null;

function isAllowedGameUrl(rawUrl: string): boolean {
  try {
    const { protocol, hostname } = new URL(rawUrl);
    return protocol === "https:" && (hostname === "tribalwars2.com" || hostname.endsWith(".tribalwars2.com"));
  } catch {
    return false;
  }
}

function openOutside(url: string) {
  if (url.startsWith("https://")) void shell.openExternal(url);
}

function secureGameContents(contents: WebContents) {
  contents.setWindowOpenHandler(({ url }) => {
    // Links do próprio jogo abrem no mesmo browser; tudo o resto vai para o browser do sistema.
    if (isAllowedGameUrl(url)) void contents.loadURL(url).catch(() => undefined);
    else openOutside(url);
    return { action: "deny" };
  });
  contents.on("will-navigate", (event, url) => {
    if (isAllowedGameUrl(url)) return;
    event.preventDefault();
    openOutside(url);
  });
}

/** Ctrl+0…9 funciona mesmo com o rato e o teclado dentro do jogo. */
function listenShortcuts(contents: WebContents) {
  contents.on("before-input-event", (event, input) => {
    if (input.type !== "keyDown" || !input.control || input.alt || input.shift || input.meta) return;
    const quick = quickActive ? { Enter: "done", NumpadEnter: "done", Space: "skip" }[input.code] : undefined;
    if (quick) {
      event.preventDefault();
      if (!input.isAutoRepeat) win?.webContents.send("quick", quick);
      return;
    }
    if (!/^Digit\d$/.test(input.code)) return;
    event.preventDefault();
    if (!input.isAutoRepeat) win?.webContents.send("shortcut", Number(input.code.slice(5)));
  });
}

const bundledScript = path.join(__dirname, "../dist/estratega");
const scriptDir = () => path.join(app.getPath("userData"), "estratega");

const webhookFile = () => path.join(app.getPath("userData"), "discord.bin");
function readWebhook(): string | null {
  try { return validWebhook(safeStorage.decryptString(fs.readFileSync(webhookFile()))); } catch { return null; }
}
function saveWebhook(raw: unknown): boolean {
  if (raw === null) { fs.rmSync(webhookFile(), { force: true }); return true; }
  const url = validWebhook(raw);
  if (!url || !safeStorage.isEncryptionAvailable()) return false;
  fs.writeFileSync(webhookFile(), safeStorage.encryptString(url));
  return true;
}
const discord = async (title: string, body: string) => {
  const url = readWebhook();
  return url ? sendDiscord((u, init) => net.fetch(u, init), url, title, body) : false;
};

const bridge = createBridge({
  dir: app.getPath("userData"),
  options: () => options,
  onStatus: () => updateTray(),
  // O aviso do Windows já é dado pela própria Estratega TW2.
  onAttack: (world, e) => { if (win && !win.isFocused()) win.flashFrame(true); void discord(`${world}: ${e.title}`, e.body); },
  onSummary: (world, body) => { notify(`Resumo do dia em ${world}`, body); void discord(`Resumo do dia em ${world}`, body); },
  onWorld: (id, name) => win?.webContents.send("world", { id, name }),
  onResumed: (world, names) => notify(`${world}: voltei a ligar o que estava ligado`, `${names.length} ${names.length === 1 ? "parte" : "partes"} da Estratega TW2. Para parar tudo: botão direito no ícone junto ao relógio.`)
});

const loadEstratega = createLoader({
  read: () => pickScript(bundledScript, scriptDir()).code,
  enabled: () => estratega,
  onDuplicate: () => notify("Este mundo já está aberto noutro separador", "A Estratega TW2 só trabalha no primeiro, para não dar ordens a dobrar."),
  onLoaded: (contents, key) => bridge.track(contents, key),
  onGone: id => bridge.untrack(id),
  onError: error => { console.error(error); notify("A Estratega TW2 não abriu", "Recarrega o separador do jogo. O jogo funciona na mesma sem ela."); }
});

function guardShell(contents: WebContents) {
  contents.setWindowOpenHandler(({ url }) => { openOutside(url); return { action: "deny" }; });
  contents.on("will-navigate", (event, url) => {
    if (DEV_URL && url.startsWith(DEV_URL)) return;
    event.preventDefault();
    openOutside(url);
  });
}

const shellPreferences = (webviewTag: boolean): WebPreferences => ({
  preload: path.join(__dirname, "preload.js"),
  contextIsolation: true, nodeIntegration: false, sandbox: true, webviewTag,
  // Os avisos têm de tocar a horas mesmo com a janela minimizada ou escondida.
  backgroundThrottling: false
});

function loadShell(target: BrowserWindow, view: "main" | PopupKind) {
  if (DEV_URL) void target.loadURL(`${DEV_URL}?view=${view}`);
  else void target.loadFile(path.join(__dirname, "../dist/index.html"), { query: { view } });
}

type WindowState = { width: number; height: number; maximized: boolean; trayHint: boolean };
const stateFile = () => path.join(app.getPath("userData"), "window-state.json");

function readWindowState(): WindowState {
  const fallback = { width: 1500, height: 940, maximized: false, trayHint: false };
  try {
    const raw = JSON.parse(fs.readFileSync(stateFile(), "utf8")) as Partial<WindowState>;
    return {
      width: Number.isFinite(raw.width) ? Number(raw.width) : fallback.width,
      height: Number.isFinite(raw.height) ? Number(raw.height) : fallback.height,
      maximized: raw.maximized === true, trayHint: raw.trayHint === true
    };
  } catch {
    return fallback;
  }
}

function createWindow() {
  const state = readWindowState();
  // O Windows guarda o ícone de cada .exe pelo caminho e continuava a mostrar o antigo: a janela usa um ficheiro próprio.
  const icon = app.isPackaged ? path.join(process.resourcesPath, "coroa.ico") : path.join(__dirname, "../build/coroa.ico");
  win = new BrowserWindow({
    icon,
    width: state.width, height: state.height, minWidth: 1000, minHeight: 640,
    title: "TW2 Companion",
    backgroundColor: "#0b0b0b",
    autoHideMenuBar: true,
    // A barra de título é desenhada pela aplicação; os botões da janela continuam a ser os do Windows.
    titleBarStyle: "hidden",
    titleBarOverlay: { color: "#0b0b0b", symbolColor: "#d6d6d6", height: 39 },
    show: false,
    webPreferences: shellPreferences(true)
  });
  win.setAppDetails({ appId: APP_ID, appIconPath: icon, appIconIndex: 0, relaunchCommand: `"${process.execPath}"`, relaunchDisplayName: "TW2 Companion" });

  win.once("ready-to-show", () => {
    if (state.maximized) win?.maximize();
    win?.show();
  });
  win.on("close", event => {
    if (!win) return;
    const hide = closeToTray && !quitting && tray !== null;
    const hint = hide && !state.trayHint;
    state.trayHint ||= hide;
    const { width, height } = win.getNormalBounds();
    try {
      fs.writeFileSync(stateFile(), JSON.stringify({ width, height, maximized: win.isMaximized(), trayHint: state.trayHint }));
    } catch { /* perder o tamanho da janela não é grave */ }
    if (!hide) return;
    event.preventDefault();
    win.hide();
    if (hint) notify("O TW2 Companion continua ligado", "Está junto ao relógio e os avisos mantêm-se. Para fechar de vez: botão direito no ícone, Sair.");
  });
  // Não atrasar o encerramento do Windows.
  win.on("query-session-end", () => { quitting = true; });
  win.on("focus", () => win?.flashFrame(false));
  win.on("closed", () => { win = null; for (const p of popups.values()) p.close(); });

  guardShell(win.webContents);
  listenShortcuts(win.webContents);
  win.webContents.on("will-attach-webview", (event, prefs, params) => {
    delete prefs.preload;
    prefs.nodeIntegration = false;
    prefs.contextIsolation = true;
    prefs.sandbox = true;
    // Os comandos agendados têm de sair a horas mesmo com a janela escondida.
    prefs.backgroundThrottling = false;
    if (!isAllowedGameUrl(params.src) || params.partition !== GAME_PARTITION) event.preventDefault();
  });
  win.webContents.on("did-attach-webview", (_event, guest) => { secureGameContents(guest); listenShortcuts(guest); loadEstratega(guest); });
  loadShell(win, "main");
}

function openPopup(kind: PopupKind) {
  const existing = popups.get(kind);
  if (existing) { existing.show(); existing.focus(); return; }
  const mini = kind === "mini";
  const popup = new BrowserWindow({
    ...(mini
      ? { width: 300, height: 92, resizable: false, maximizable: false, minimizable: false, fullscreenable: false, frame: false, alwaysOnTop: true, skipTaskbar: true }
      : { width: 620, height: 860, minWidth: 460, minHeight: 420, titleBarStyle: "hidden" as const, titleBarOverlay: { color: "#0b0b0b", symbolColor: "#d6d6d6", height: 39 } }),
    title: mini ? "Mini contador" : "TW2 Companion: painel", backgroundColor: "#0b0b0b", autoHideMenuBar: true, show: false,
    webPreferences: shellPreferences(false)
  });
  if (mini) popup.setAlwaysOnTop(true, "screen-saver");
  popups.set(kind, popup);
  popup.once("ready-to-show", () => popup.show());
  popup.on("closed", () => popups.delete(kind));
  guardShell(popup.webContents);
  loadShell(popup, kind);
}

function notify(title: string, body: string) {
  if (!Notification.isSupported()) return;
  const notification = new Notification({ title: title.slice(0, 120), body: body.slice(0, 400), silent: true });
  notification.on("click", focusWindow);
  notification.show();
}

function createTray() {
  const image = nativeImage.createFromPath(path.join(__dirname, "../dist/icon.png"));
  // Sem ícone não haveria forma de voltar a abrir a janela, por isso nesse caso fechar fecha mesmo.
  if (image.isEmpty()) return;
  tray = new Tray(image.resize({ width: 16, height: 16 }));
  updateTray();
  tray.on("click", focusWindow);
}

/** O que está ligado em cada mundo, e parar tudo com um clique. */
function updateTray() {
  if (!tray || tray.isDestroyed()) return;
  const worlds = bridge.summary(), total = worlds.reduce((n, w) => n + w.running.length, 0);
  // O Windows corta a dica aos 127 caracteres.
  tray.setToolTip(`TW2 Companion${total ? `: ${total} a trabalhar` : ""}`);
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: "Abrir", click: focusWindow },
    { type: "separator" },
    ...worlds.map(w => ({ label: `${w.world}: ${w.running.join(", ") || "nada ligado"}`, enabled: false })),
    { label: "Parar tudo", enabled: total > 0, click: () => void bridge.stopAll() },
    { type: "separator" },
    { label: "Sair", click: () => app.quit() }
  ]));
}

const updatesDir = () => path.join(app.getPath("userData"), "updates");
let update: Update | null = null;
let checking: Promise<Update | null> | null = null;

/** Endereço das versões (package.json). Vazio: só conta a pasta deste computador. */
function updateUrl(): string {
  try {
    const { updateUrl: url } = JSON.parse(fs.readFileSync(path.join(app.getAppPath(), "package.json"), "utf8")) as { updateUrl?: unknown };
    return typeof url === "string" ? url : "";
  } catch {
    return "";
  }
}

let fetching: Promise<void> | null = null;
/** Descarrega em segundo plano; sem internet fica para a próxima. */
function fetchOnline(): Promise<void> {
  const base = updateUrl();
  if (!app.isPackaged || !base) return Promise.resolve();
  fetching ??= fetchUpdates({
    base, get: url => net.fetch(url, { cache: "no-store" }), appVersion: app.getVersion(),
    scriptVersion: pickScript(bundledScript, scriptDir()).version, updatesDir: updatesDir(), scriptDir: scriptDir()
  }).then(found => {
    if (found.estratega) notify(`Estratega TW2 ${found.estratega} pronta`, "Entra em vigor quando recarregares o separador do jogo.");
  }).catch((error: unknown) => console.error("Atualizações:", error)).finally(() => { fetching = null; });
  return fetching;
}

/** Procura uma versão nova e avisa a janela principal quando aparece. */
function checkUpdate(): Promise<Update | null> {
  // Em desenvolvimento não há nada instalado para substituir.
  if (!app.isPackaged) return Promise.resolve(null);
  checking ??= findUpdate(updatesDir(), app.getVersion()).then(found => {
    if (found && found.version !== update?.version) win?.webContents.send("update", found.version);
    update = found;
    return found;
  }).finally(() => { checking = null; });
  return checking;
}

async function installUpdate(): Promise<boolean> {
  // Verifica outra vez: o ficheiro pode ter mudado desde a última procura.
  const found = await checkUpdate();
  if (!found || !(await runInstaller(found))) return false;
  quitting = true;
  app.quit();
  return true;
}

/** O que há para voltar atrás: a aplicação e a Estratega TW2 que se descarregou à parte. */
function previous() {
  const bundled = (JSON.parse(fs.readFileSync(path.join(bundledScript, "estratega.json"), "utf8")) as { version: string }).version;
  const script = pickScript(bundledScript, scriptDir()).version;
  return { app: app.isPackaged ? previousInstaller(updatesDir(), app.getVersion())?.version ?? null : null, estratega: isNewer(script, bundled) ? bundled : null, script };
}

async function goBack(kind: unknown): Promise<boolean> {
  if (kind === "estratega" && previous().estratega) {
    blockVersion(scriptDir(), previous().script);
    return true;
  }
  const old = kind === "app" && app.isPackaged ? previousInstaller(updatesDir(), app.getVersion()) : null;
  if (!old) return false;
  blockVersion(updatesDir(), app.getVersion());
  if (!(await runInstaller(old))) return false;
  quitting = true;
  app.quit();
  return true;
}

/** Só as nossas janelas podem falar com o processo principal. */
function isOurs(event: IpcMainEvent | IpcMainInvokeEvent) {
  return [win, ...popups.values()].some(w => w && !w.isDestroyed() && w.webContents === event.sender);
}

function focusWindow() {
  if (!win) return;
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.setAppUserModelId(APP_ID);
  app.on("second-instance", focusWindow);
  app.on("before-quit", () => { quitting = true; });
  void app.whenReady().then(async () => {
    const found = await checkUpdate();
    if (found && firstAttempt(updatesDir(), found.version) && await installUpdate()) return;
    const allowed = new Set(["fullscreen", "pointerLock", "clipboard-sanitized-write", "notifications"]);
    session.fromPartition(GAME_PARTITION).setPermissionRequestHandler((_contents, permission, done) => done(allowed.has(permission)));

    ipcMain.on("app:notify", (event, title: unknown, body: unknown) => {
      if (!isOurs(event) || typeof title !== "string" || typeof body !== "string") return;
      if (win && !win.isFocused()) win.flashFrame(true);
      notify(title, body);
    });
    ipcMain.on("app:close-to-tray", (event, value: unknown) => { if (isOurs(event)) closeToTray = value === true; });
    ipcMain.on("app:estratega", (event, value: unknown) => { if (win && event.sender === win.webContents) estratega = value === true; });
    ipcMain.on("app:options", (event, value: unknown) => {
      if (!win || event.sender !== win.webContents || !value || typeof value !== "object") return;
      const v = value as Partial<Options> & { autostart?: unknown };
      options = { resume: v.resume === true, summary: v.summary === true, summaryHour: Number.isInteger(v.summaryHour) ? Math.min(23, Math.max(0, v.summaryHour!)) : 22 };
      // Em desenvolvimento isto punha o Electron vazio a arrancar com o Windows.
      if (app.isPackaged && app.getLoginItemSettings().openAtLogin !== (v.autostart === true)) app.setLoginItemSettings({ openAtLogin: v.autostart === true });
    });
    ipcMain.handle("discord:status", event => isOurs(event) && readWebhook() !== null);
    ipcMain.handle("discord:set", (event, value: unknown) => isOurs(event) && saveWebhook(value));
    ipcMain.handle("discord:test", event => (isOurs(event) ? discord("Teste do TW2 Companion", "Os avisos de ataque chegam aqui.") : false));
    ipcMain.on("app:copies", event => {
      if (!isOurs(event)) return;
      const dir = path.join(app.getPath("userData"), "copias");
      fs.mkdirSync(dir, { recursive: true });
      void shell.openPath(dir);
    });
    ipcMain.handle("update:previous", event => (isOurs(event) ? previous() : null));
    ipcMain.handle("update:back", (event, kind: unknown) => (isOurs(event) ? goBack(kind) : false));
    setInterval(() => void bridge.poll(), 5000);
    ipcMain.on("app:quick", (event, value: unknown) => { if (win && event.sender === win.webContents) quickActive = value === true; });
    ipcMain.handle("app:copy", (event, text: unknown) => {
      if (!isOurs(event) || typeof text !== "string" || text.length > 2_000_000) return false;
      clipboard.writeText(text);
      return true;
    });
    ipcMain.on("window:open", (event, kind: unknown) => { if (isOurs(event) && (kind === "panel" || kind === "mini")) openPopup(kind); });
    ipcMain.on("window:main", (event, panel: unknown) => {
      if (!isOurs(event)) return;
      focusWindow();
      if (typeof panel === "string") win?.webContents.send("panel", panel);
    });
    ipcMain.on("state:push", (event, json: unknown) => {
      if (!isOurs(event) || typeof json !== "string") return;
      lastState = json;
      for (const w of [win, ...popups.values()]) if (w && !w.isDestroyed() && w.webContents !== event.sender) w.webContents.send("state", json);
    });
    ipcMain.handle("state:last", event => (isOurs(event) ? lastState : null));

    ipcMain.handle("update:check", async event => {
      if (!isOurs(event)) return null;
      await fetchOnline();
      return (await checkUpdate())?.version ?? null;
    });
    ipcMain.handle("update:install", event => (isOurs(event) ? installUpdate() : false));
    setInterval(() => void checkUpdate(), 10 * 60000);
    setInterval(() => void fetchOnline().then(checkUpdate), 60 * 60000);

    createTray();
    createWindow();
    app.on("activate", () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
  });
  app.on("window-all-closed", () => { if (process.platform !== "darwin") app.quit(); });
}
