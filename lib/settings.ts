import "server-only";
import { existsSync, statSync } from "node:fs";
import { prisma } from "./db";
import { getHost } from "./host";
import { decryptSecret, encryptSecret } from "./secret";
import type { SettingsDTO } from "./types";
import { LANG_COOKIE, isLang } from "./i18n";

export const SYNC_INTERVALS = [0, 15, 30, 60, 120, 240, 720, 1440]; // minutos (0 = solo manual)

/** Medianoche de hoy en la hora local del PC (para "solo entregas desde hoy"). */
export function todayStart(): Date {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}

export async function getSettings(userId: string) {
  return (
    (await prisma.userSettings.findUnique({ where: { userId } })) ??
    (await prisma.userSettings.create({ data: { userId, createFrom: todayStart() } }))
  );
}

/** Ajustes que se pueden enviar al navegador (nunca la contraseña de Moodle). */
export async function publicSettings(userId: string): Promise<SettingsDTO> {
  const s = await getSettings(userId);
  const host = getHost();
  return {
    setupDone: s.setupDone,
    calendarUrl: s.calendarUrl ?? "",
    moodleUrl: s.moodleUrl ?? "",
    moodleUser: s.moodleUser ?? "",
    hasMoodlePass: Boolean(s.moodlePassEnc),
    moodleMode: s.moodleMode,
    syncEveryMin: s.syncEveryMin,
    createFrom: s.createFrom ? s.createFrom.toISOString() : null,
    vaultPath: s.vaultPath ?? "",
    isDesktop: Boolean(host),
    launchAtLogin: host ? host.getLaunchAtLogin() : false,
    appVersion: host?.version ?? "dev",
    canUninstall: host?.canUninstall?.() ?? false,
    language: isLang(s.language) ? s.language : "es",
  };
}
export type PublicSettings = SettingsDTO;

export interface SettingsInput {
  calendarUrl?: string;
  moodleUrl?: string;
  moodleUser?: string;
  moodlePass?: string; // "" = borrar; undefined = no cambiar
  moodleMode?: string;
  syncEveryMin?: number;
  createFrom?: string | null; // AAAA-MM-DD o null
  vaultPath?: string;
  setupDone?: boolean;
  launchAtLogin?: boolean;
  language?: string;
}

const isHttpUrl = (u: string) => /^https?:\/\/\S+$/i.test(u);

export function normalizeMoodleUrl(u: string): string {
  let url = u.trim().replace(/\/+$/, "");
  if (url && !/^https?:\/\//i.test(url)) url = `https://${url}`;
  return url.replace(/\/(login|my|course)(\/.*)?$/i, ""); // si pegan una página interna, nos quedamos con la base
}

export async function updateSettings(userId: string, input: SettingsInput): Promise<string | null> {
  await getSettings(userId);
  const data: Record<string, unknown> = {};

  if (input.calendarUrl !== undefined) {
    const u = input.calendarUrl.trim();
    if (u && !isHttpUrl(u)) return "El enlace del calendario debe empezar por http:// o https://";
    data.calendarUrl = u || null;
  }
  if (input.moodleUrl !== undefined) {
    const u = normalizeMoodleUrl(input.moodleUrl);
    if (u && !isHttpUrl(u)) return "La dirección de Moodle no es válida";
    data.moodleUrl = u || null;
  }
  if (input.moodleUser !== undefined) data.moodleUser = input.moodleUser.trim() || null;
  if (input.moodlePass !== undefined) data.moodlePassEnc = input.moodlePass ? encryptSecret(input.moodlePass) : null;
  if (input.moodleMode !== undefined) {
    if (!["auto", "api", "playwright"].includes(input.moodleMode)) return "Modo de Moodle no válido";
    data.moodleMode = input.moodleMode;
  }
  if (input.syncEveryMin !== undefined) {
    if (!SYNC_INTERVALS.includes(Number(input.syncEveryMin))) return "Frecuencia de sincronización no válida";
    data.syncEveryMin = Number(input.syncEveryMin);
  }
  if (input.createFrom !== undefined) {
    if (input.createFrom === null || input.createFrom === "") data.createFrom = null;
    else {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(input.createFrom)) return "Fecha no válida";
      data.createFrom = new Date(`${input.createFrom}T00:00:00`);
    }
  }
  if (input.vaultPath !== undefined) {
    const p = input.vaultPath.trim();
    if (p && !(existsSync(p) && statSync(p).isDirectory())) return "La carpeta de Obsidian no existe";
    data.vaultPath = p || null;
  }
  if (input.language !== undefined) {
    if (!isLang(input.language)) return "Idioma no válido";
    data.language = input.language;
    getHost()?.setLanguage?.(input.language);
  }
  if (input.setupDone !== undefined) data.setupDone = Boolean(input.setupDone);
  if (input.launchAtLogin !== undefined) getHost()?.setLaunchAtLogin(Boolean(input.launchAtLogin));

  if (Object.keys(data).length) await prisma.userSettings.update({ where: { userId }, data });
  return null;
}

/** Configuración de Moodle lista para conectar (con la contraseña descifrada). */
export async function moodleConfigFor(userId: string) {
  const s = await getSettings(userId);
  const password = decryptSecret(s.moodlePassEnc);
  if (!s.moodleUrl || !s.moodleUser || !password) return null;
  return { baseUrl: s.moodleUrl, username: s.moodleUser, password, mode: s.moodleMode };
}

/** Guarda el idioma en una cookie para pintar ya en ese idioma (también la pantalla de entrar). */
export async function rememberLanguage(lang: string) {
  if (!isLang(lang)) return;
  getHost()?.setLanguage?.(lang);
  const { cookies } = await import("next/headers");
  (await cookies()).set(LANG_COOKIE, lang, { path: "/", sameSite: "lax", maxAge: 60 * 60 * 24 * 365 * 5 });
}
