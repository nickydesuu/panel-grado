import "server-only";
import { mkdirSync } from "node:fs";
import path from "node:path";

/**
 * Carpeta de datos de la app (imagen de fondo, clave de cifrado…).
 * - App instalada: la pone Electron (%APPDATA%\Panel Grado).
 * - Desarrollo: ./data
 */
export function dataDir(): string {
  const dir = path.resolve(process.env.PANEL_DATA_DIR || "./data");
  mkdirSync(dir, { recursive: true });
  return dir;
}

/** Carpeta propia de cada usuario (cada uno su imagen de fondo, etc.). */
export function userDir(userId: string): string {
  if (!/^[a-z0-9]+$/i.test(userId)) throw new Error("id de usuario no válido");
  const dir = path.join(dataDir(), "users", userId);
  mkdirSync(dir, { recursive: true });
  return dir;
}
