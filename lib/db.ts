import { PrismaClient } from "@prisma/client";
import { PrismaLibSQL } from "@prisma/adapter-libsql/web";

/**
 * Base de datos de la app:
 *  - Normal: SQLite en este PC (DATABASE_URL, %APPDATA%\Panel Grado\panel.db).
 *  - Nube (opcional, Ajustes → Sincronizar entre dispositivos): Turso (libSQL) por HTTP, para usar
 *    la misma cuenta desde varios PCs. Electron pone PANEL_DB_URL y PANEL_DB_TOKEN al arrancar.
 * Se usa el cliente "web" de libSQL (solo HTTP, sin módulos nativos) para que se empaquete sin líos.
 */
export interface CloudConfig {
  url: string;
  token: string;
}

/** libsql://x.turso.io → https://x.turso.io (peticiones HTTP normales, sin websockets). */
export function cloudHttpUrl(url: string): string {
  return url.trim().replace(/^libsql:\/\//i, "https://").replace(/\/+$/, "");
}

export function createPrisma(cloud?: CloudConfig | null): PrismaClient {
  if (!cloud) return new PrismaClient();
  return new PrismaClient({ adapter: new PrismaLibSQL({ url: cloudHttpUrl(cloud.url), authToken: cloud.token }) });
}

/** ¿Esta ejecución usa la base de datos de la nube? */
export const cloudMode = Boolean(process.env.PANEL_DB_URL);

// En desarrollo Next recarga módulos: guardamos una sola instancia en globalThis.
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const prisma =
  globalForPrisma.prisma ??
  createPrisma(cloudMode ? { url: process.env.PANEL_DB_URL!, token: process.env.PANEL_DB_TOKEN ?? "" } : null);

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;
