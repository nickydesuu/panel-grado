import { PrismaClient } from "@prisma/client";

// En desarrollo Next recarga módulos: guardamos una sola instancia en globalThis
// para no abrir decenas de conexiones a SQLite.
const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const prisma = globalForPrisma.prisma ?? new PrismaClient();

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;
