/**
 * Puente con la app de escritorio (Electron).
 * El proceso principal de Electron arranca el servidor de Next dentro del mismo proceso y deja en
 * globalThis.__panelHost las funciones que solo él puede hacer: cifrar con Windows, diálogos nativos,
 * abrir archivos, notificaciones, arranque con Windows…
 * En desarrollo (npm run dev, sin Electron) no existe y se usan alternativas (ver lib/desktop.ts).
 */
export interface PanelHost {
  version: string;
  encrypt(text: string): string | null; // null si el cifrado del sistema no está disponible
  decrypt(data: string): string | null;
  pickFile(initialPath?: string | null): Promise<string | null>;
  pickFolder(initialPath?: string | null): Promise<string | null>;
  openPath(filePath: string): Promise<string>; // "" si va bien, o el mensaje de error
  openExternal(url: string): Promise<void>;
  notify(title: string, body: string): void;
  getUpdateState(): UpdateState;
  /** Busca (y si hay, descarga) una versión nueva. "" o el mensaje de error. */
  checkForUpdates(): string;
  /** Cierra la app, instala la versión descargada y la vuelve a abrir. */
  installUpdate(): string;
  /** Base de datos en la nube de este PC: su dirección (el token nunca sale de Electron) o null. */
  getCloud?(): { url: string } | null;
  setCloud?(cfg: { url: string; token: string } | null): void;
  /** Cierra y vuelve a abrir la app (para cambiar de base de datos). */
  restart?(): void;
  canUninstall(): boolean;
  /** Idioma de la bandeja y de los avisos de la app (es | ca | en). */
  setLanguage?(lang: string): void;
  /** "" si se ha lanzado el desinstalador (la app se cierra sola), o el mensaje de error. */
  uninstall(deleteData: boolean): string;
  getLaunchAtLogin(): boolean;
  setLaunchAtLogin(on: boolean): void;
}

export interface UpdateState {
  status: "idle" | "checking" | "none" | "available" | "downloaded" | "error" | "unsupported";
  version: string; // versión nueva (si la hay)
  percent: number; // descarga
  error: string;
  checkedAt: string;
}

/** Lo que el servidor deja a Electron (p. ej. para el botón "Sincronizar ahora" de la bandeja). */
export interface PanelServer {
  syncAll(trigger: "manual" | "cron" | "startup"): Promise<void>;
}

const g = globalThis as unknown as { __panelHost?: PanelHost; __panelServer?: PanelServer };

export function getHost(): PanelHost | null {
  return g.__panelHost ?? null;
}

export function setServerHooks(s: PanelServer) {
  g.__panelServer = s;
}
