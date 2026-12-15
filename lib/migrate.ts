import "server-only";
import type { PrismaClient } from "@prisma/client";
import { prisma } from "./db";
import { MIGRATIONS } from "./migrations.generated";

/**
 * Crea o actualiza la base de datos al arrancar la app.
 * Guarda en la tabla _app_migrations qué migraciones se han aplicado y solo aplica las nuevas,
 * así al instalar una versión nueva los datos de cada usuario se conservan.
 */
let done: Promise<void> | null = null;

export function ensureDatabase(): Promise<void> {
  if (!done) done = migrate().catch((e) => { done = null; throw e; });
  return done;
}

async function migrate() {
  await migrateClient(prisma);
}

/** Aplica las migraciones que falten en una base de datos (la de este PC o la de la nube). */
export async function migrateClient(prisma: PrismaClient) {
  await prisma.$executeRawUnsafe(
    `CREATE TABLE IF NOT EXISTS "_app_migrations" ("name" TEXT NOT NULL PRIMARY KEY, "appliedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP)`,
  );
  const rows = await prisma.$queryRawUnsafe<{ name: string }[]>(`SELECT "name" FROM "_app_migrations"`);
  const applied = new Set(rows.map((r) => r.name));

  for (const m of MIGRATIONS) {
    if (applied.has(m.name)) continue;
    const statements = m.sql
      .split(/;\s*(?:\r?\n|$)/)
      .map((s) => s.replace(/^\s*--.*$/gm, "").trim())
      .filter(Boolean);
    await prisma.$transaction([
      ...statements.map((s) => prisma.$executeRawUnsafe(s)),
      prisma.$executeRawUnsafe(`INSERT INTO "_app_migrations" ("name") VALUES (?)`, m.name),
    ]);
    console.log(`[db] migración aplicada: ${m.name} (${statements.length} sentencias)`);
  }
  await prisma.$executeRawUnsafe("PRAGMA foreign_keys = ON");
}
