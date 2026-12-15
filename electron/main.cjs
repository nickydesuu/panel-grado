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
// Pruebas con la app SIN instalar: otra carpeta de datos, para no tocar nunca la de una instalación real
if (!app.isPackaged || process.env.PANEL_TEST_PROFILE) app.setPath("userData", path.join(app.getPath("appData"), `Panel Grado (prueba${process.env.PANEL_TEST_PROFILE ? " " + process.env.PANEL_TEST_PROFILE : ""})`));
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

/* ------------------------------ idioma (bandeja, avisos y diálogos) ------------------------------ */

const MAIN_TEXT = {
  es: {
    startFail: "Panel Grado no ha podido arrancar", log: "Registro",
    pickFile: "Selecciona el documento de la tarea", pickFolder: "Elige la carpeta de tu bóveda de Obsidian",
    docs: "Documentos (Word, PDF, PowerPoint, Excel…)", all: "Todos los archivos",
    updTitle: "Panel Grado {v} lista", updBody: "Ve a Ajustes → Actualizaciones para instalarla (o se instalará sola al salir).",
    hideTitle: "Panel Grado sigue abierto", hideBody: "Está en la bandeja del sistema. Para cerrarlo del todo: clic derecho en el icono → Salir.",
    open: "Abrir Panel Grado", sync: "Sincronizar ahora", quit: "Salir",
    updating: "Actualizando Panel Grado", updatingBody: "Instalando la versión {v}. La app se volverá a abrir sola en unos segundos…",
    updatingSlow: "Está tardando más de lo normal. Si no se abre sola, ábrela desde el escritorio.", close: "Cerrar",
  },
  ca: {
    startFail: "Panel Grado no s'ha pogut iniciar", log: "Registre",
    pickFile: "Selecciona el document de la tasca", pickFolder: "Tria la carpeta de la teva volta d'Obsidian",
    docs: "Documents (Word, PDF, PowerPoint, Excel…)", all: "Tots els fitxers",
    updTitle: "Panel Grado {v} a punt", updBody: "Ves a Configuració → Actualitzacions per instal·lar-la (o s'instal·larà sola en sortir).",
    hideTitle: "Panel Grado continua obert", hideBody: "És a la safata del sistema. Per tancar-lo del tot: clic dret a la icona → Surt.",
    open: "Obre Panel Grado", sync: "Sincronitza ara", quit: "Surt",
    updating: "Actualitzant Panel Grado", updatingBody: "Instal·lant la versió {v}. L'app es tornarà a obrir sola d'aquí a uns segons…",
    updatingSlow: "Està trigant més del normal. Si no s'obre sola, obre-la des de l'escriptori.", close: "Tanca",
  },
  en: {
    startFail: "Panel Grado could not start", log: "Log",
    pickFile: "Select the task document", pickFolder: "Choose your Obsidian vault folder",
    docs: "Documents (Word, PDF, PowerPoint, Excel…)", all: "All files",
    updTitle: "Panel Grado {v} ready", updBody: "Go to Settings → Updates to install it (or it will install itself when you quit).",
    hideTitle: "Panel Grado is still running", hideBody: "It is in the system tray. To close it completely: right-click the icon → Quit.",
    open: "Open Panel Grado", sync: "Sync now", quit: "Quit",
    updating: "Updating Panel Grado", updatingBody: "Installing version {v}. The app will reopen by itself in a few seconds…",
    updatingSlow: "This is taking longer than usual. If it does not reopen, open it from the desktop.", close: "Close",
  },
};
const langFile = () => path.join(app.getPath("userData"), "language.txt");
let lang = (() => {
  try {
    const l = fs.readFileSync(langFile(), "utf8").trim();
    return MAIN_TEXT[l] ? l : "es";
  } catch {
    return "es";
  }
})();
const T = (k, v) => MAIN_TEXT[lang][k].replace("{v}", v ?? "");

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
  dialog.showErrorBox(T("startFail"), `${err?.message ?? err}\n\n${T("log")}: ${path.join(logDir, "main.log")}`);
  app.exit(1);
}

/* ------------------------------ puente para el servidor ------------------------------ */

const docFilters = () => [
  { name: T("docs"), extensions: ["docx", "doc", "odt", "rtf", "pdf", "pptx", "ppt", "xlsx", "xls", "txt", "md"] },
  { name: T("all"), extensions: ["*"] },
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
      title: T("pickFile"),
      defaultPath: initialPath && fs.existsSync(path.dirname(initialPath)) ? path.dirname(initialPath) : app.getPath("documents"),
      properties: ["openFile"],
      filters: docFilters(),
    });
    return r.canceled ? null : r.filePaths[0];
  },
  async pickFolder(initialPath) {
    const r = await dialog.showOpenDialog(focusedWindow(), {
      title: T("pickFolder"),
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
  setLanguage(l) {
    if (!MAIN_TEXT[l] || l === lang) return;
    lang = l;
    try { fs.writeFileSync(langFile(), l); } catch {}
    if (tray) tray.setContextMenu(trayMenu());
  },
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
    showUpdatingWindow(updateState.version);
    // instala sin preguntas y vuelve a abrir la app (la ventanita de "Actualizando…" sigue abierta mientras)
    setTimeout(() => autoUpdater.quitAndInstall(true, true), 700);
    return "";
  },
  /** Tamaño de la interfaz: "auto" o un factor (0.5-1.6), y el que se está usando ahora. */
  getUiScale: () => ({ mode: uiScale === "auto" ? "auto" : "manual", scale: uiScale === "auto" ? null : uiScale, current: currentZoom() }),
  setUiScale(v) {
    uiScale = typeof v === "number" && v >= 0.5 && v <= 1.6 ? Math.round(v * 100) / 100 : "auto";
    try { fs.writeFileSync(uiFile(), JSON.stringify({ scale: uiScale })); } catch {}
    applyZoom();
    return { mode: uiScale === "auto" ? "auto" : "manual", scale: uiScale === "auto" ? null : uiScale, current: currentZoom() };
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
      globalThis.__panelHost.notify(T("updTitle", i.version), T("updBody"));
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

/**
 * Ventanita "Actualizando…" mientras se instala la versión nueva. La app se cierra para instalarse, así
 * que no puede ser una ventana suya: es un .hta (mshta, incluido en Windows) que se cierra solo cuando el
 * panel vuelve a responder (la app nueva ya está abierta).
 */
function showUpdatingWindow(version) {
  try {
    const esc = (t) => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;");
    const port = new URL(baseUrl).port || "47319";
    const icon = fs.existsSync(iconPath) ? iconPath.replace(/\\/g, "/") : "";
    const hta = `<!DOCTYPE html><html><head><meta http-equiv="x-ua-compatible" content="ie=9"><meta charset="utf-8">
<title>${esc(T("updating"))}</title>
<hta:application id="upd" applicationname="PanelGradoUpdate" border="none" caption="no" showintaskbar="yes" singleinstance="yes" scroll="no" icon="${esc(icon)}" />
<style>
html,body{margin:0;height:100%;background:#0f1426;font-family:"Segoe UI",sans-serif;color:#e2e8f0;overflow:hidden}
.box{height:100%;box-sizing:border-box;border:1px solid #334155;padding:26px 28px;background:#0f1426}
h1{font-size:17px;font-weight:400;margin:0 0 8px 0;color:#fff}
p{font-size:13px;color:#94a3b8;margin:0 0 18px 0;line-height:1.45}
.bar{height:6px;background:#1e293b;border-radius:3px;overflow:hidden;position:relative}
.fill{position:absolute;height:6px;width:35%;background:#22d3ee;border-radius:3px;left:-35%}
button{margin-top:16px;background:#164e63;color:#a5f3fc;border:1px solid #0e7490;padding:6px 14px;font-size:12px;display:none}
</style></head><body><div class="box">
<h1>${esc(T("updating"))}</h1><p id="msg">${esc(T("updatingBody", version))}</p>
<div class="bar"><div class="fill" id="fill"></div></div>
<button id="btn" onclick="window.close()">${esc(T("close"))}</button></div>
<script>
var k=(screen.deviceXDPI||96)/(screen.logicalXDPI||96),W=Math.round(480*k),H=Math.round(200*k);try{window.resizeTo(W,H);window.moveTo((screen.availWidth-W)/2,(screen.availHeight-H)/2);}catch(e){}
var x=-35;setInterval(function(){x+=1.4;if(x>100)x=-35;document.getElementById("fill").style.left=x+"%";},30);
var t0=new Date().getTime(),slow=false;
function check(){
  var el=(new Date().getTime()-t0)/1000;
  if(el>6){try{var r=new ActiveXObject("MSXML2.XMLHTTP");r.open("GET","http://127.0.0.1:${port}/manifest.webmanifest?t="+new Date().getTime(),false);r.send();if(r.status==200){setTimeout(function(){window.close();},1500);return;}}catch(e){}}
  if(el>180&&!slow){slow=true;document.getElementById("msg").innerHTML="${esc(T("updatingSlow")).replace(/"/g, "&quot;")}";document.getElementById("btn").style.display="inline-block";}
  setTimeout(check,1500);
}
setTimeout(check,1000);
</script></body></html>`;
    const file = path.join(app.getPath("temp"), "panel-grado-actualizando.hta");
    fs.writeFileSync(file, hta, "utf8");
    spawn("mshta.exe", [file], { detached: true, stdio: "ignore" }).unref();
  } catch (e) {
    console.error("[update] ventanita", e);
  }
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
    minWidth: 900,
    minHeight: 600,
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
  // Tamaño de la interfaz: se ajusta solo al tamaño de la ventana (o al que elijas en Personalización)
  win.on("resize", applyZoom);
  win.on("maximize", applyZoom);
  win.on("unmaximize", applyZoom);
  win.webContents.on("did-finish-load", applyZoom);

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
      globalThis.__panelHost.notify(T("hideTitle"), T("hideBody"));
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

/* ------------------------------ tamaño de la interfaz (zoom) ------------------------------ */

// El panel está pensado para unos 1600 × 950 píxeles. En pantallas más pequeñas (o con el escalado de
// Windows al 125-150 %) se hace todo un poco más pequeño para que quepa sin barras de desplazamiento.
const DESIGN_W = 1600;
const DESIGN_H = 950;
const uiFile = () => path.join(app.getPath("userData"), "ui.json");
let uiScale = (() => {
  try {
    const v = JSON.parse(fs.readFileSync(uiFile(), "utf8")).scale;
    return typeof v === "number" && v >= 0.5 && v <= 1.6 ? v : "auto";
  } catch {
    return "auto";
  }
})();

function autoZoom() {
  if (!win || win.isDestroyed()) return 1;
  const [w, h] = win.getContentSize();
  return Math.max(0.6, Math.min(1.15, Math.min(w / DESIGN_W, h / DESIGN_H)));
}

function currentZoom() {
  return Math.round((uiScale === "auto" ? autoZoom() : uiScale) * 100) / 100;
}

function applyZoom() {
  if (!win || win.isDestroyed()) return;
  const z = currentZoom();
  if (Math.abs(win.webContents.getZoomFactor() - z) > 0.005) win.webContents.setZoomFactor(z);
  // La barra de título de la web debe medir lo mismo que los botones de Windows (36 px reales)
  win.webContents.executeJavaScript(`document.documentElement.style.setProperty("--tb-real", "${(TITLEBAR_HEIGHT / z).toFixed(2)}px"); document.documentElement.style.setProperty("--tb-pr", "${(150 / z).toFixed(1)}px")`).catch(() => {});
}

function showWindow() {
  if (!win || win.isDestroyed()) return createWindow();
  if (win.isMinimized()) win.restore();
  if (!win.isVisible()) win.maximize();
  win.show();
  win.focus();
}

function trayMenu() {
  return Menu.buildFromTemplate([
      { label: T("open"), click: showWindow },
      {
        label: T("sync"),
        click: () => globalThis.__panelServer?.syncAll("manual").catch((e) => console.error("[sync]", e)),
      },
      { type: "separator" },
      {
        label: T("quit"),
        click: () => {
          quitting = true;
          app.quit();
        },
      },
  ]);
}

function createTray() {
  tray = new Tray(iconPath);
  tray.setToolTip("Panel Grado");
  tray.setContextMenu(trayMenu());
  tray.on("click", showWindow);
}

/* ------------------------------ inicio ------------------------------ */

async function main() {
  await startServer();
  createTray();
  createWindow();
  setupUpdater();
  // Solo para probar la ventanita de "Actualizando…" sin publicar una versión
  if (process.argv.includes("--test-updating-window")) setTimeout(() => showUpdatingWindow(app.getVersion()), 3000);
}

app.on("before-quit", () => {
  quitting = true;
});
// Con la ventana escondida la app sigue viva en la bandeja
app.on("window-all-closed", () => {});
