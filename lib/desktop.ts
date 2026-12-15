import "server-only";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { getHost } from "./host";

/**
 * Acciones de escritorio. Funcionan porque el servidor corre en TU PC y en tu sesión
 * de Windows: el navegador no puede saber la ruta real de un archivo ni abrir Word,
 * pero el servidor sí.
 */

// En la app instalada todo esto lo hace Electron (lib/host.ts). Lo de PowerShell de abajo es solo
// la alternativa para el modo desarrollo en el navegador (npm run dev).

/**
 * PowerShell escribe sus errores en formato CLIXML ("#< CLIXML <Objs …><S S="Error">…").
 * Esto saca solo el texto del mensaje, para mostrar algo legible en el panel.
 */
function readableError(raw: string): string {
  if (!raw.includes("CLIXML")) return raw.trim();
  const parts = [...raw.matchAll(/<S S="Error">([\s\S]*?)<\/S>/g)].map((m) => m[1]);
  const text = parts
    .join("")
    .replace(/_x000D__x000A_/g, "\n")
    .replace(/_x([0-9A-F]{4})_/g, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&apos;/g, "'");
  return text.split("\n").map((l) => l.trim()).filter(Boolean)[0] ?? "Error de PowerShell";
}

/**
 * Ejecuta un script de PowerShell oculto.
 * Los datos variables (rutas…) se pasan en `env` y el script los lee con $env:NOMBRE:
 * así ningún carácter de la ruta (comillas, ’, $…) puede romper el código.
 */
function runPowerShell(script: string, timeoutMs: number, env: Record<string, string> = {}): Promise<string> {
  // -EncodedCommand (UTF-16LE en base64) evita problemas de comillas y acentos en el propio script.
  const encoded = Buffer.from(script, "utf16le").toString("base64");
  return new Promise((resolve, reject) => {
    const ps = spawn("powershell.exe", ["-NoProfile", "-STA", "-ExecutionPolicy", "Bypass", "-EncodedCommand", encoded], {
      windowsHide: true,
      env: { ...process.env, ...env },
    });
    let out = "";
    let err = "";
    ps.stdout.on("data", (d) => (out += d.toString("utf8")));
    ps.stderr.on("data", (d) => (err += d.toString("utf8")));
    const timer = setTimeout(() => ps.kill(), timeoutMs);
    ps.on("close", (code) => {
      clearTimeout(timer);
      if (code === 0) resolve(out.trim());
      else reject(new Error(readableError(err) || `PowerShell terminó con código ${code}`));
    });
  });
}

/** Abre el diálogo "Abrir archivo" (encima de todo) y devuelve la ruta elegida, o null si cancelas. */
export async function pickFile(initialPath?: string | null): Promise<string | null> {
  const host = getHost();
  if (host) return host.pickFile(initialPath);
  return pickFileWithPowerShell(initialPath);
}

/** Elegir una carpeta (la bóveda de Obsidian). */
export async function pickFolder(initialPath?: string | null): Promise<string | null> {
  const host = getHost();
  if (host) return host.pickFolder(initialPath);
  const script = `
[Console]::OutputEncoding = [Text.Encoding]::UTF8
Add-Type -AssemblyName System.Windows.Forms
$d = New-Object System.Windows.Forms.FolderBrowserDialog
$d.Description = 'Elige la carpeta de tu bóveda de Obsidian'
if ($env:PANEL_INITIAL_DIR) { $d.SelectedPath = $env:PANEL_INITIAL_DIR }
if ($d.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) { Write-Output ("OK|" + $d.SelectedPath) }
`;
  const result = await runPowerShell(script, 10 * 60_000, { PANEL_INITIAL_DIR: initialPath ?? "" });
  const ok = result.split(/\r?\n/).find((l) => l.startsWith("OK|"));
  return ok ? ok.slice(3) : null;
}

async function pickFileWithPowerShell(initialPath?: string | null): Promise<string | null> {
  const initialDir = initialPath && existsSync(path.dirname(initialPath)) ? path.dirname(initialPath) : "";
  const script = `
[Console]::OutputEncoding = [Text.Encoding]::UTF8
Add-Type -AssemblyName System.Windows.Forms
Add-Type @"
using System;
using System.Runtime.InteropServices;
public static class PanelFg {
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, IntPtr pid);
  [DllImport("kernel32.dll")] public static extern uint GetCurrentThreadId();
  [DllImport("user32.dll")] public static extern bool AttachThreadInput(uint a, uint b, bool attach);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool BringWindowToTop(IntPtr hWnd);
  // Windows no deja que un proceso en segundo plano se ponga delante ("foreground lock").
  // Truco estándar: enganchar un momento nuestra entrada a la de la ventana que tienes delante
  // (el panel), y desde ahí sí se permite pasar al frente.
  public static void Bring(IntPtr hWnd) {
    IntPtr fg = GetForegroundWindow();
    uint fgThread = GetWindowThreadProcessId(fg, IntPtr.Zero);
    uint me = GetCurrentThreadId();
    bool attached = fgThread != 0 && fgThread != me && AttachThreadInput(me, fgThread, true);
    BringWindowToTop(hWnd);
    SetForegroundWindow(hWnd);
    if (attached) AttachThreadInput(me, fgThread, false);
  }
}
"@
# Ventana "dueña" del selector: invisible (1x1 px, opacidad 0), siempre encima y centrada,
# para que el selector salga delante de todo y en el centro de la pantalla.
$owner = New-Object System.Windows.Forms.Form
$owner.FormBorderStyle = 'None'
$owner.ShowInTaskbar = $false
$owner.TopMost = $true
$owner.Opacity = 0
$owner.StartPosition = 'Manual'
$area = [System.Windows.Forms.Screen]::PrimaryScreen.WorkingArea
$owner.Size = New-Object System.Drawing.Size(1, 1)
$owner.Location = New-Object System.Drawing.Point(($area.Left + [int]($area.Width / 2)), ($area.Top + [int]($area.Height / 3)))
$owner.Show()
[PanelFg]::Bring($owner.Handle)
$owner.Activate()
$d = New-Object System.Windows.Forms.OpenFileDialog
$d.Title = 'Selecciona el documento de la tarea'
$d.Filter = 'Documentos (Word, PDF, PowerPoint, Excel...)|*.docx;*.doc;*.odt;*.rtf;*.pdf;*.pptx;*.ppt;*.xlsx;*.xls;*.txt;*.md|Todos los archivos|*.*'
$init = $env:PANEL_INITIAL_DIR
$d.InitialDirectory = if ($init) { $init } else { [Environment]::GetFolderPath('MyDocuments') }
$r = $d.ShowDialog($owner)
if ($r -eq [System.Windows.Forms.DialogResult]::OK) { Write-Output ("OK|" + $d.FileName) } else { Write-Output ("RESULT|" + $r) }
$owner.Dispose()
`;
  const t0 = Date.now();
  // La carpeta inicial va por variable de entorno, NO dentro del script: una ruta como
  // "…gestió d’informació" lleva un apóstrofo tipográfico (’) que PowerShell trata como comilla.
  const result = await runPowerShell(script, 10 * 60_000, { PANEL_INITIAL_DIR: initialDir });
  const ok = result.split(/\r?\n/).find((l) => l.startsWith("OK|"));
  if (ok) return ok.slice(3);
  // Si se "cancela" en menos de medio segundo, la ventana no llegó a mostrarse (nadie cancela tan rápido a mano).
  if (Date.now() - t0 < 500) throw new Error(`El selector no se pudo mostrar (${result || "sin salida"})`);
  return null;
}

/** Abre un archivo con su programa predeterminado (un .docx → Word). */
export async function openFile(filePath: string): Promise<void> {
  if (!existsSync(filePath)) throw new Error("El archivo ya no existe en esa ruta (¿lo has movido o renombrado?)");
  const host = getHost();
  if (host) {
    const err = await host.openPath(filePath);
    if (err) throw new Error(err);
    return;
  }
  spawn("explorer.exe", [filePath], { detached: true, stdio: "ignore", windowsHide: false }).unref();
}

/**
 * Abre la app de escritorio de Claude con su enlace "claude://", que registra al instalarse.
 * Funciona en cualquier PC que la tenga instalada (no depende de rutas de este PC).
 */
export async function openClaude(): Promise<void> {
  const host = getHost();
  if (host) return host.openExternal("claude://");
  spawn("explorer.exe", ["claude://"], { detached: true, stdio: "ignore" }).unref();
}
