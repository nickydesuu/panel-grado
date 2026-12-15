import { PrismaClient } from "@prisma/client";

/**
 * Base de datos de este PC (SQLite, %APPDATA%\Panel Grado\panel.db). La app trabaja siempre con ella;
 * las cuentas enlazadas a la nube se sincronizan aparte (lib/cloudSync.ts).
 */
// En desarrollo Next recarga módulos: guardamos una sola instancia en globalThis.
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const prisma = globalForPrisma.prisma ?? new PrismaClient();

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;
