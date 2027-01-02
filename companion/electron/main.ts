import { app, BrowserWindow, dialog, ipcMain, Menu, nativeImage, net, Notification, safeStorage, session, shell, Tray } from "electron";
import type { IpcMainEvent, IpcMainInvokeEvent, WebContents, WebPreferences } from "electron";
import fs from "node:fs";
import path from "node:path";
import { blockVersion, findUpdate, firstAttempt, isNewer, previousInstaller, runInstaller, verifyInstaller } from "./updater";
import { isAllowedExternal } from "./links";
import type { Update } from "./updater";
import { createLoader } from "./estratega";
import { fetchUpdates, pickScript } from "./online";
import { createFrames } from "./frames";
import { createBridge } from "./bridge";
import type { Options } from "./bridge";
import { sendDiscord, validWebhook } from "./discord";
import { createGuard, TICK } from "./guard";
import { createRemote, SITE } from "./remote";
import { createNotices } from "./notices";
import { channels, isQuiet, readWarnings, WARNINGS } from "./warnings";
import type { NoticeKind } from "./warnings";

const GAME_PARTITION = "persist:tw2";
const DEV_URL = app.isPackaged ? undefined : process.env.VITE_DEV_SERVER_URL;
let win: BrowserWindow | null = null;
let tray: Tray | null = null;
let quitting = false;
let closeToTray = true;
const APP_ID = "app.tw2companion";
/** Definições > Estratega TW2 no jogo. */
let estratega = true;
let warnings = WARNINGS;
let options: Options = { resume: true, summary: true, summaryHour: 22, weekly: true };

function isAllowedGameUrl(rawUrl: string): boolean {
  try {
    const { protocol, hostname } = new URL(rawUrl);
    return protocol === "https:" && (hostname === "tribalwars2.com" || hostname.endsWith(".tribalwars2.com"));
  } catch {
    return false;
  }
}

function openOutside(url: string) {
  if (isAllowedExternal(url)) void shell.openExternal(url);
}

function secureGameContents(contents: WebContents) {
  contents.setWindowOpenHandler(({ url }) => {
    // Links do próprio jogo abrem no mesmo browser; tudo o resto vai para o browser do sistema.
    if (isAllowedGameUrl(url)) void contents.loadURL(url).catch(() => undefined);
    else openOutside(url);
    return { action: "deny" };
  });
  // Com ataques à espera, o jogo pede para não sair. Sem isto, o botão de recarregar não fazia nada, e sem dizer porquê.
  contents.on("will-prevent-unload", event => {
    if (guard.reloading(contents.id)) { event.preventDefault(); return; }
    if (!win) return;
    const choice = dialog.showMessageBoxSync(win, {
      type: "question", title: "TW2 Companion", message: "Há ataques agendados à espera de sair.",
      detail: "Ficam guardados, mas não sai nenhum enquanto o jogo volta a abrir.", buttons: ["Continuar", "Ficar aqui"], defaultId: 1, cancelId: 1, noLink: true
    });
    if (choice === 0) event.preventDefault();
  });
  contents.on("will-navigate", (event, url) => {
    if (isAllowedGameUrl(url)) return;
    event.preventDefault();
    openOutside(url);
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
const discord = async (title: string, body: string, look?: { color?: number; mention?: boolean; link?: string }) => {
  const url = readWebhook();
  return url ? sendDiscord((u, init) => net.fetch(u, init), url, title, body, look) : false;
};

const notices = createNotices({
  file: path.join(app.getPath("userData"), "avisos.json"),
  onChange: n => { win?.webContents.send("notices", n); showBadge(n.unread); }
});
const COLORS: Partial<Record<NoticeKind, number>> = { attack: 0xe0862f, session: 0xd9483b, stopped: 0xd9483b, commander: 0xd9483b, full: 0xeeb04e, summary: 0x9cc267, weekly: 0x9cc267 };

/** Todos os avisos passam por aqui: ficam na central, e depois seguem para onde escolheste. */
function warn(kind: NoticeKind, world: string, title: string, body: string, noble = false) {
  notices.add({ kind, noble, world, title, body });
  const to = channels(warnings, { kind, noble }, new Date().getHours());
  const full = world ? `${world}: ${title}` : title;
  if (to.pc) notify(full, body);
  if (to.discord) void discord(noble ? `NOBRE A CAMINHO em ${world}` : full, noble ? `${title}\n${body}` : body, { color: noble ? 0xd9483b : COLORS[kind], mention: noble && warnings.discord.mention });
}

/** O ponto vermelho no ícone da barra de tarefas. */
function showBadge(unread: number) {
  if (!win || win.isDestroyed() || process.platform !== "win32") return;
  if (!unread) { win.setOverlayIcon(null, ""); return; }
  const size = 32, pixels = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const cover = Math.min(1, Math.max(0, 13 - Math.hypot(x - 15.5, y - 15.5)));
    // Azul, verde, vermelho e transparência, já multiplicados.
    pixels.set([0x3b, 0x48, 0xe0, 255].map(v => Math.round(v * cover)), (y * size + x) * 4);
  }
  win.setOverlayIcon(nativeImage.createFromBitmap(pixels, { width: size, height: size }), `${unread} avisos por ler`);
}

const bridge = createBridge({
  dir: app.getPath("userData"),
  options: () => ({ ...options, quiet: isQuiet(warnings.quiet, new Date().getHours()) }),
  onStatus: () => { updateTray(); win?.webContents.send("status", bridge.summary()); },
  onEvent: (world, e) => {
    const noble = e.type === "attack" && e.noble;
    if (e.type === "attack" && win && !win.isFocused()) win.flashFrame(true);
    if (noble && warnings.nobleAlarm) win?.webContents.send("alarm", { world, title: e.title, body: e.body });
    warn(e.type, world, e.type === "stopped" ? `${e.title} parou` : e.title, e.body, noble);
  },
  onConnection: (id, offline, kicked) => guard.connection(id, offline, kicked),
  onSummary: (world, body) => warn("summary", world, "Resumo do dia", body),
  onWeekly: (world, dates, body) => warn("weekly", world, `Semana de ${dates}`, body),
  onWorld: (id, name) => { worldNames.set(id, name); win?.webContents.send("world", { id, name }); },
  onResumed: (world, names) => warn("info", world, "Voltei a ligar o que estava ligado", `${names.length} ${names.length === 1 ? "parte" : "partes"} da Estratega TW2. Para parar tudo: botão direito no ícone junto ao relógio.`)
});

const phoneFile = () => path.join(app.getPath("userData"), "remoto.bin");
const phone = createRemote({
  post: async body => {
    const r = await net.fetch(`${SITE}/api/caixa`, { method: "POST", headers: { "content-type": "application/json" }, body, signal: AbortSignal.timeout(12_000) });
    if (!r.ok) throw new Error(String(r.status));
    return r.json() as Promise<unknown>;
  },
  load: () => { try { const t = safeStorage.decryptString(fs.readFileSync(phoneFile())); return /^[\w-]{20,100}$/.test(t) ? t : null; } catch { return null; } },
  save: token => {
    try {
      if (token === null) { fs.rmSync(phoneFile(), { force: true }); return true; }
      if (!safeStorage.isEncryptionAvailable()) return false;
      fs.writeFileSync(phoneFile(), safeStorage.encryptString(token));
      return true;
    } catch { return false; }
  },
  state: async () => ({ version: app.getVersion(), worlds: await bridge.live(), notices: notices.get().list.slice(0, 20) }),
  stop: () => bridge.stopAll(), turn: request => bridge.turn(request)
});

const loadEstratega = createLoader({
  read: () => pickScript(bundledScript, scriptDir()).code,
  enabled: () => estratega,
  onDuplicate: () => notify("Este mundo já está aberto noutro separador", "A Estratega TW2 só trabalha no primeiro, para não dar ordens a dobrar."),
  onLoaded: (contents, key) => bridge.track(contents, key),
  onGone: id => bridge.untrack(id),
  onError: error => { console.error(error); notify("A Estratega TW2 não abriu", "Recarrega o separador do jogo. O jogo funciona na mesma sem ela."); }
});

/** O nome fica guardado: quando o separador bloqueia, a ligação à Estratega já se perdeu. */
const worldNames = new Map<number, string>();
const nameOf = (id: number) => worldNames.get(id) ?? "Tribal Wars 2";
const guard = createGuard({
  online: () => net.isOnline(),
  onRecover: (id, why) => warn("info", nameOf(id), "Voltei a abrir o jogo", why === "offline" ? "Estava sem ligação há mais de 3 minutos." : "O separador tinha bloqueado."),
  onTrouble: (id, trouble) => warn("session", nameOf(id), "Precisa de ti", trouble === "kicked"
    ? "O servidor fechou a ligação. Pode estar aberto noutro sítio, por isso não recarreguei. Quando quiseres voltar, recarrega o separador."
    : "O jogo já parou várias vezes na última hora e deixei de tentar. Abre a aplicação e recarrega o separador.")
});

const frames = createFrames(() => (win && !win.isDestroyed() ? win : null));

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
    backgroundColor: "#14100b",
    autoHideMenuBar: true,
    // A barra de título é desenhada pela aplicação; os botões da janela continuam a ser os do Windows.
    titleBarStyle: "hidden",
    titleBarOverlay: { color: "#1b140d", symbolColor: "#e6d8bd", height: 43 },
    show: false,
    // O alarme de nobres tem de tocar sem ninguém ter carregado na janela.
    webPreferences: { ...shellPreferences(true), autoplayPolicy: "no-user-gesture-required" }
  });
  if (process.platform === "win32") win.setAppDetails({ appId: APP_ID, appIconPath: icon, appIconIndex: 0, relaunchCommand: `"${process.execPath}"`, relaunchDisplayName: "TW2 Companion" });

  win.once("ready-to-show", () => {
    if (state.maximized) win?.maximize();
    win?.show();
    showBadge(notices.get().unread);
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
  win.on("focus", () => { win?.flashFrame(false); frames.apply(); if (Date.now() - lastFetch > 2 * 60000) void fetchOnline().then(checkUpdate); });
  for (const name of ["blur", "show", "hide", "minimize", "restore"] as const) win.on(name as "blur", () => frames.apply());
  win.on("closed", () => { win = null; });

  guardShell(win.webContents);
  win.webContents.on("will-attach-webview", (event, prefs, params) => {
    delete prefs.preload;
    prefs.nodeIntegration = false;
    prefs.contextIsolation = true;
    prefs.sandbox = true;
    // Os comandos agendados têm de sair a horas mesmo com a janela escondida.
    prefs.backgroundThrottling = false;
    if (!isAllowedGameUrl(params.src) || params.partition !== GAME_PARTITION) event.preventDefault();
  });
  win.webContents.on("did-attach-webview", (_event, guest) => { secureGameContents(guest); frames.watch(guest); guard.watch(guest); guest.once("destroyed", () => worldNames.delete(guest.id)); loadEstratega(guest); });
  if (DEV_URL) void win.loadURL(DEV_URL);
  else void win.loadFile(path.join(__dirname, "../dist/index.html"));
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
let onlineOk = true, lastFetch = 0;
/** Descarrega em segundo plano; sem internet fica para a próxima. */
function fetchOnline(): Promise<void> {
  const base = updateUrl();
  if (!app.isPackaged || !base) return Promise.resolve();
  if (!fetching) lastFetch = Date.now();
  fetching ??= fetchUpdates({
    onProgress: (version, percent) => win?.webContents.send("update-progress", { version, percent }),
    base, get: url => net.fetch(url, { cache: "no-store" }), appVersion: app.getVersion(),
    scriptVersion: pickScript(bundledScript, scriptDir()).version, updatesDir: updatesDir(), scriptDir: scriptDir()
  }).then(found => {
    onlineOk = true;
    if (found.app && found.app !== update?.version) warn("update", "", `TW2 Companion ${found.app} pronto a instalar`, "Usa o botão no topo da aplicação.");
    if (found.estratega) warn("update", "", `Estratega TW2 ${found.estratega} pronta`, "Entra em vigor quando recarregares o separador do jogo.");
  }).catch((error: unknown) => { onlineOk = false; console.error("Atualizações:", error); }).finally(() => { fetching = null; win?.webContents.send("update-progress", null); });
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
  if (!found || !(await verifyInstaller(updatesDir(), found)) || !(await runInstaller(found))) return false;
  quitting = true;
  app.quit();
  return true;
}

/** O que há para voltar atrás: a aplicação e a Estratega TW2 que se descarregou à parte. */
async function previous() {
  const bundled = (JSON.parse(fs.readFileSync(path.join(bundledScript, "estratega.json"), "utf8")) as { version: string }).version;
  const script = pickScript(bundledScript, scriptDir()).version;
  const old = app.isPackaged ? previousInstaller(updatesDir(), app.getVersion()) : null;
  const appBack = old && await verifyInstaller(updatesDir(), old) ? old.version : null;
  return { app: appBack, estratega: isNewer(script, bundled) ? bundled : null, script };
}

async function goBack(kind: unknown): Promise<boolean> {
  if (kind === "estratega" && (await previous()).estratega) {
    blockVersion(scriptDir(), (await previous()).script);
    return true;
  }
  const old = kind === "app" && app.isPackaged ? previousInstaller(updatesDir(), app.getVersion()) : null;
  if (!old || !(await verifyInstaller(updatesDir(), old))) return false;
  blockVersion(updatesDir(), app.getVersion());
  if (!(await runInstaller(old))) return false;
  quitting = true;
  app.quit();
  return true;
}

/** Só a nossa janela pode falar com o processo principal: nunca a página do jogo. */
function isOurs(event: IpcMainEvent | IpcMainInvokeEvent) {
  return win !== null && !win.isDestroyed() && win.webContents === event.sender;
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
  // Em desenvolvimento a identificação é outra: com a mesma, o Windows mostrava o ícone do Electron na barra de tarefas.
  app.setAppUserModelId(app.isPackaged ? APP_ID : `${APP_ID}.dev`);
  app.on("second-instance", focusWindow);
  app.on("before-quit", () => { quitting = true; });
  void app.whenReady().then(async () => {
    const found = await checkUpdate();
    if (found && firstAttempt(updatesDir(), found.version) && await installUpdate()) return;
    const allowed = new Set(["fullscreen", "pointerLock", "clipboard-sanitized-write", "notifications"]);
    session.fromPartition(GAME_PARTITION).setPermissionRequestHandler((_contents, permission, done) => done(allowed.has(permission)));

    ipcMain.on("app:close-to-tray", (event, value: unknown) => { if (isOurs(event)) closeToTray = value === true; });
    ipcMain.on("app:active-view", (event, value: unknown) => { if (isOurs(event) && Number.isInteger(value)) frames.setActive(value as number); });
    ipcMain.on("app:estratega", (event, value: unknown) => { if (win && event.sender === win.webContents) estratega = value === true; });
    ipcMain.on("app:options", (event, value: unknown) => {
      if (!win || event.sender !== win.webContents || !value || typeof value !== "object") return;
      const v = value as Partial<Options> & { autostart?: unknown };
      warnings = readWarnings(v);
      options = { weekly: warnings.pc.weekly || warnings.discord.weekly, resume: v.resume === true, summary: v.summary === true, summaryHour: Number.isInteger(v.summaryHour) ? Math.min(23, Math.max(0, v.summaryHour!)) : 22 };
      // Em desenvolvimento isto punha o Electron vazio a arrancar com o Windows.
      if (app.isPackaged && app.getLoginItemSettings().openAtLogin !== (v.autostart === true)) app.setLoginItemSettings({ openAtLogin: v.autostart === true });
    });
    ipcMain.handle("notices:get", event => (isOurs(event) ? notices.get() : null));
    ipcMain.on("notices:read", event => { if (isOurs(event)) notices.read(); });
    ipcMain.on("notices:clear", event => { if (isOurs(event)) notices.clear(); });
    ipcMain.handle("status:get", event => (isOurs(event) ? bridge.summary() : []));
    ipcMain.handle("status:stop", async event => { if (isOurs(event)) await bridge.stopAll(); });
    ipcMain.handle("discord:status", event => isOurs(event) && readWebhook() !== null);
    ipcMain.handle("discord:set", (event, value: unknown) => isOurs(event) && saveWebhook(value));
    ipcMain.handle("discord:test", event => (isOurs(event) ? discord("Teste do TW2 Companion", "Os avisos de ataque chegam aqui.") : false));
    ipcMain.handle("phone:status", event => (isOurs(event) ? phone.status() : null));
    ipcMain.handle("phone:renew", event => (isOurs(event) ? phone.renew() : null));
    ipcMain.handle("phone:send", event => {
      const link = isOurs(event) ? phone.status().link : null;
      return link ? discord("Abre o TW2 Companion no telemóvel", "Toca no link. Quem o tiver vê as tuas aldeias e pode ligar e parar partes da Estratega TW2.", { link }) : false;
    });
    ipcMain.handle("phone:off", event => (isOurs(event) ? phone.off() : null));
    // Até à 0.12.1 a página era servida por este computador, com outro código.
    fs.rmSync(path.join(app.getPath("userData"), "telemovel.bin"), { force: true });
    phone.start();
    ipcMain.on("app:copies", event => {
      if (!isOurs(event)) return;
      const dir = path.join(app.getPath("userData"), "copias");
      fs.mkdirSync(dir, { recursive: true });
      void shell.openPath(dir);
    });
    ipcMain.handle("update:previous", event => (isOurs(event) ? previous() : null));
    ipcMain.handle("update:back", (event, kind: unknown) => (isOurs(event) ? goBack(kind) : false));
    /** Caiu na página inicial sem ser por escolha: com a janela à frente, vês e decides tu. */
    ipcMain.handle("app:unattended", (event, id: unknown) => isOurs(event) && typeof id === "number" && (guard.recovering(id) || !win!.isFocused()));
    ipcMain.on("app:session-lost", (event, id: unknown) => {
      if (isOurs(event) && typeof id === "number") warn("session", nameOf(id), "A sessão caiu", "Abre a aplicação e entra outra vez no jogo. Até lá, nada está a trabalhar.");
    });
    setInterval(() => void bridge.poll(), 5000);
    setInterval(guard.tick, TICK);
    ipcMain.handle("update:check", async event => {
      if (!isOurs(event)) return null;
      await fetchOnline();
      return { version: (await checkUpdate())?.version ?? null, ok: onlineOk };
    });
    ipcMain.handle("update:install", event => (isOurs(event) ? installUpdate() : false));
    setInterval(() => void fetchOnline().then(checkUpdate), 10 * 60000);

    createTray();
    createWindow();
    app.on("activate", () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
  });
  app.on("window-all-closed", () => { if (process.platform !== "darwin") app.quit(); });
}
