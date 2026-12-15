/**
 * Panel Grado — proceso principal de Electron.
 *
 *  - Arranca el servidor de Next.js (salida "standalone") DENTRO de este proceso.
 *  - Datos de la app: %APPDATA%\Panel Grado (base de datos, imágenes de fondo, registros).
 *  - Ventana propia + icono en la bandeja del sistema (cerrar = esconder; sigue sincronizando).
 *  - Deja al servidor (globalThis.__panelHost) lo que solo puede hacer Electron: cifrado de Windows,
 *    diálogos nativos, abrir archivos/enlaces, notificaciones y arranque con Windows.
 */
const { app, BrowserWindow, Tray, Menu, dialog, shell, Notification, safeStorage } = require("electron");
const { spawn } = require("child_process");
const { autoUpdater } = require("electron-updater");
const fs = require("fs");
const net = require("net");
const path = require("path");
const http = require("http");

app.setName("Panel Grado"); // → userData = %APPDATA%\Panel Grado
app.setAppUserModelId("cat.panelgrado.app"); // necesario para las notificaciones de Windows

const TITLEBAR_HEIGHT = 36; // igual que --tb en app/globals.css
const PREFERRED_PORT = 47319; // fijo para que el navegador recuerde tus colores (van por origen)
const startHidden = process.argv.includes("--hidden"); // al arrancar con Windows: directo a la bandeja
const serverDir = app.isPackaged ? path.join(process.resourcesPath, "server") : path.join(__dirname, "..", ".next", "standalone");
const iconPath = app.isPackaged ? path.join(process.resourcesPath, "panel.ico") : path.join(__dirname, "..", "assets", "panel.ico");

let win = null;
let tray = null;
let baseUrl = "";
let quitting = false;
let hideNoticeShown = false;

/* ------------------------------ registro ------------------------------ */

const logDir = path.join(app.getPath("userData"), "logs");
fs.mkdirSync(logDir, { recursive: true });
const logFile = fs.createWriteStream(path.join(logDir, "main.log"), { flags: "a" });
for (const level of ["log", "warn", "error"]) {
  const orig = console[level].bind(console);
  console[level] = (...args) => {
    orig(...args);
    logFile.write(`${new Date().toISOString()} [${level}] ${args.map((a) => (a instanceof Error ? a.stack : typeof a === "string" ? a : JSON.stringify(a))).join(" ")}\n`);
  };
}

/* ------------------------------ una sola instancia ------------------------------ */

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", () => showWindow());
  app.whenReady().then(main).catch(fatal);
}

function fatal(err) {
  console.error("[fatal]", err);
  dialog.showErrorBox("Panel Grado no ha podido arrancar", `${err?.message ?? err}\n\nRegistro: ${path.join(logDir, "main.log")}`);
  app.exit(1);
}

/* ------------------------------ puente para el servidor ------------------------------ */

const DOC_FILTERS = [
  { name: "Documentos (Word, PDF, PowerPoint, Excel…)", extensions: ["docx", "doc", "odt", "rtf", "pdf", "pptx", "ppt", "xlsx", "xls", "txt", "md"] },
  { name: "Todos los archivos", extensions: ["*"] },
];

globalThis.__panelHost = {
  version: app.getVersion(),
  encrypt(text) {
    if (!safeStorage.isEncryptionAvailable()) return null;
    return safeStorage.encryptString(text).toString("base64");
  },
  decrypt(data) {
    try {
      return safeStorage.decryptString(Buffer.from(data, "base64"));
    } catch {
      return null;
    }
  },
  async pickFile(initialPath) {
    const r = await dialog.showOpenDialog(focusedWindow(), {
      title: "Selecciona el documento de la tarea",
      defaultPath: initialPath && fs.existsSync(path.dirname(initialPath)) ? path.dirname(initialPath) : app.getPath("documents"),
      properties: ["openFile"],
      filters: DOC_FILTERS,
    });
    return r.canceled ? null : r.filePaths[0];
  },
  async pickFolder(initialPath) {
    const r = await dialog.showOpenDialog(focusedWindow(), {
      title: "Elige la carpeta de tu bóveda de Obsidian",
      defaultPath: initialPath && fs.existsSync(initialPath) ? initialPath : app.getPath("documents"),
      properties: ["openDirectory"],
    });
    return r.canceled ? null : r.filePaths[0];
  },
  openPath: (p) => shell.openPath(p),
  openExternal: (url) => shell.openExternal(url),
  notify(title, body) {
    if (!Notification.isSupported()) return;
    const n = new Notification({ title, body, icon: iconPath });
    n.on("click", () => showWindow());
    n.show();
  },
  /** Solo en la app instalada (con su desinstalador al lado del .exe). */
  canUninstall: () => app.isPackaged && fs.existsSync(uninstallerPath()),
  /**
   * Abre el desinstalador de Windows y cierra la app (si no, sus archivos estarían en uso).
   * deleteData = desinstalación completa: también borra %APPDATA%\Panel Grado (todas las cuentas).
   */
  uninstall(deleteData) {
    const exe = uninstallerPath();
    if (!app.isPackaged || !fs.existsSync(exe)) return "No se encuentra el desinstalador (¿la app no está instalada?)";
    if (app.getLoginItemSettings().openAtLogin) app.setLoginItemSettings({ openAtLogin: false });
    console.log(`[main] desinstalando (borrar datos: ${Boolean(deleteData)})`);
    const child = spawn(exe, [deleteData ? "--delete-app-data" : "--keep-app-data"], { detached: true, stdio: "ignore" });
    child.unref();
    setTimeout(() => {
      quitting = true;
      app.quit();
    }, 400);
    return "";
  },
  /* Actualizaciones (GitHub Releases, ver "publish" en package.json) */
  getUpdateState: () => ({ ...updateState }),
  checkForUpdates: () => checkForUpdates(true),
  installUpdate() {
    if (updateState.status !== "downloaded") return "Aún no hay ninguna actualización descargada";
    quitting = true;
    setImmediate(() => autoUpdater.quitAndInstall(true, true)); // instala sin preguntas y vuelve a abrir la app
    return "";
  },
  getLaunchAtLogin: () => app.getLoginItemSettings().openAtLogin,
  setLaunchAtLogin: (on) => app.setLoginItemSettings({ openAtLogin: Boolean(on), args: ["--hidden"] }),
};

/* ------------------------------ actualizaciones ------------------------------ */

/** idle | checking | none | available (descargando) | downloaded | error | unsupported */
const updateState = { status: app.isPackaged ? "idle" : "unsupported", version: "", percent: 0, error: "", checkedAt: "" };
let updateNotified = "";

function setupUpdater() {
  if (!app.isPackaged) return;
  autoUpdater.autoDownload = true; // si hay versión nueva se descarga sola
  autoUpdater.autoInstallOnAppQuit = true; // y si no le das al botón, se instala al salir
  autoUpdater.logger = { info: (m) => console.log("[update]", m), warn: (m) => console.warn("[update]", m), error: (m) => console.error("[update]", m), debug: () => {} };
  autoUpdater.on("checking-for-update", () => Object.assign(updateState, { status: "checking", error: "" }));
  autoUpdater.on("update-not-available", () => Object.assign(updateState, { status: "none", checkedAt: new Date().toISOString() }));
  autoUpdater.on("update-available", (i) => Object.assign(updateState, { status: "available", version: i.version, percent: 0, checkedAt: new Date().toISOString() }));
  autoUpdater.on("download-progress", (p) => { updateState.percent = Math.round(p.percent); });
  autoUpdater.on("update-downloaded", (i) => {
    Object.assign(updateState, { status: "downloaded", version: i.version, percent: 100 });
    if (updateNotified !== i.version) {
      updateNotified = i.version;
      globalThis.__panelHost.notify(`Panel Grado ${i.version} lista`, "Ve a Ajustes → Actualizaciones para instalarla (o se instalará sola al salir).");
    }
  });
  autoUpdater.on("error", (e) => Object.assign(updateState, { status: "error", error: friendlyUpdateError(e) }));
  setTimeout(() => checkForUpdates(false), 15_000); // al arrancar (sin frenar el inicio)
  setInterval(() => checkForUpdates(false), 6 * 60 * 60_000); // y cada 6 horas
}

function checkForUpdates(manual) {
  if (!app.isPackaged) return "Las actualizaciones solo funcionan en la app instalada";
  if (["checking", "available", "downloaded"].includes(updateState.status)) return "";
  autoUpdater.checkForUpdates().catch((e) => {
    Object.assign(updateState, { status: "error", error: friendlyUpdateError(e) });
    if (manual) console.error("[update]", e);
  });
  return "";
}

function friendlyUpdateError(e) {
  const msg = String(e?.message ?? e);
  if (/ENOTFOUND|ETIMEDOUT|ECONNRE|net::|getaddrinfo/i.test(msg)) return "Sin conexión a internet";
  if (/404|latest\.yml/i.test(msg)) return "Todavía no hay ninguna versión publicada";
  return msg.split("\n")[0].slice(0, 200);
}

function uninstallerPath() {
  return path.join(path.dirname(process.execPath), `Uninstall ${app.getName()}.exe`);
}

function focusedWindow() {
  return win && !win.isDestroyed() ? win : undefined;
}

/* ------------------------------ servidor ------------------------------ */

function portFree(port) {
  return new Promise((resolve) => {
    const s = net.createServer();
    s.once("error", () => resolve(false));
    s.listen(port, "127.0.0.1", () => s.close(() => resolve(true)));
  });
}

function anyPort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.once("error", reject);
    s.listen(0, "127.0.0.1", () => {
      const { port } = s.address();
      s.close(() => resolve(port));
    });
  });
}

function waitForServer(url, timeoutMs = 60_000) {
  const t0 = Date.now();
  return new Promise((resolve, reject) => {
    const tryOnce = () => {
      http
        .get(url, (res) => {
          res.resume();
          resolve();
        })
        .on("error", () => {
          if (Date.now() - t0 > timeoutMs) reject(new Error("El servidor interno no ha respondido a tiempo"));
          else setTimeout(tryOnce, 250);
        });
    };
    tryOnce();
  });
}

async function startServer() {
  if (!fs.existsSync(path.join(serverDir, "server.js"))) {
    throw new Error(`No se encuentra el servidor en ${serverDir}. Ejecuta "npm run build" antes de abrir la app.`);
  }
  const port = (await portFree(PREFERRED_PORT)) ? PREFERRED_PORT : await anyPort();
  const dataDir = app.getPath("userData");
  Object.assign(process.env, {
    NODE_ENV: "production",
    PORT: String(port),
    HOSTNAME: "127.0.0.1", // solo accesible desde este PC
    PANEL_DATA_DIR: dataDir,
    DATABASE_URL: `file:${path.join(dataDir, "panel.db").replace(/\\/g, "/")}`,
    NEXT_TELEMETRY_DISABLED: "1",
  });
  console.log(`[main] arrancando servidor en el puerto ${port} · datos en ${dataDir}`);
  require(path.join(serverDir, "server.js")); // el servidor de Next corre dentro de este proceso
  baseUrl = `http://127.0.0.1:${port}`;
  await waitForServer(`${baseUrl}/manifest.webmanifest`);
  console.log("[main] servidor listo");
}

/* ------------------------------ ventana y bandeja ------------------------------ */

function createWindow() {
  win = new BrowserWindow({
    width: 1600,
    height: 1000,
    minWidth: 1100,
    minHeight: 700,
    show: false,
    backgroundColor: "#04060d",
    icon: iconPath,
    title: "Panel Grado",
    autoHideMenuBar: true,
    // Barra de título propia (la dibuja la web, ver components/TitleBar.tsx); Windows solo pone
    // encima sus botones de minimizar / maximizar / cerrar, del mismo color que el panel.
    titleBarStyle: "hidden",
    titleBarOverlay: { color: "#00000000", symbolColor: "#cbd5e1", height: TITLEBAR_HEIGHT },
    webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false },
  });
  win.removeMenu();
  win.loadURL(baseUrl);

  win.once("ready-to-show", () => {
    if (!startHidden) {
      win.maximize();
      win.show();
    }
  });

  // Cerrar la ventana = esconderla en la bandeja (la app sigue sincronizando)
  win.on("close", (e) => {
    if (quitting) return;
    e.preventDefault();
    win.hide();
    if (!hideNoticeShown) {
      hideNoticeShown = true;
      globalThis.__panelHost.notify("Panel Grado sigue abierto", "Está en la bandeja del sistema. Para cerrarlo del todo: clic derecho en el icono → Salir.");
    }
  });

  // Enlaces externos (Moodle, Google Docs…) → navegador del sistema, no dentro de la app
  const isInternal = (url) => url.startsWith(baseUrl);
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (!isInternal(url)) shell.openExternal(url);
    return { action: "deny" };
  });
  win.webContents.on("will-navigate", (e, url) => {
    if (!isInternal(url)) {
      e.preventDefault();
      shell.openExternal(url);
    }
  });
}

function showWindow() {
  if (!win || win.isDestroyed()) return createWindow();
  if (win.isMinimized()) win.restore();
  if (!win.isVisible()) win.maximize();
  win.show();
  win.focus();
}

function createTray() {
  tray = new Tray(iconPath);
  tray.setToolTip("Panel Grado");
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: "Abrir Panel Grado", click: showWindow },
      {
        label: "Sincronizar ahora",
        click: () => globalThis.__panelServer?.syncAll("manual").catch((e) => console.error("[sync]", e)),
      },
      { type: "separator" },
      {
        label: "Salir",
        click: () => {
          quitting = true;
          app.quit();
        },
      },
    ]),
  );
  tray.on("click", showWindow);
}

/* ------------------------------ inicio ------------------------------ */

async function main() {
  await startServer();
  createTray();
  createWindow();
  setupUpdater();
}

app.on("before-quit", () => {
  quitting = true;
});
// Con la ventana escondida la app sigue viva en la bandeja
app.on("window-all-closed", () => {});
