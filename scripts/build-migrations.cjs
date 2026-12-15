/**
 * Mete las migraciones SQL (prisma/migrations/<nombre>/migration.sql) dentro del código,
 * en lib/migrations.generated.ts, para que la app instalada las lleve consigo.
 *   node scripts/build-migrations.cjs   (se ejecuta solo antes de compilar)
 *
 * Para cambiar la base de datos en una versión nueva:
 *   1) edita prisma/schema.prisma
 *   2) npx prisma migrate diff --from-schema-datasource prisma/schema.prisma --to-schema-datamodel prisma/schema.prisma --script > prisma/migrations/0002_lo_que_sea/migration.sql
 *      (o escribe el SQL a mano)
 *   3) compila: al abrir la app, se aplican solas las migraciones que falten.
 */
const fs = require("fs");
const path = require("path");

const dir = path.join(__dirname, "..", "prisma", "migrations");
const migrations = fs
  .readdirSync(dir, { withFileTypes: true })
  .filter((d) => d.isDirectory())
  .map((d) => d.name)
  .sort()
  .map((name) => ({
    name,
    sql: fs.readFileSync(path.join(dir, name, "migration.sql"), "utf8").replace(/^﻿/, ""),
  }));

const out =
  "// ARCHIVO GENERADO por scripts/build-migrations.cjs — no lo edites a mano.\n" +
  `export const MIGRATIONS: { name: string; sql: string }[] = ${JSON.stringify(migrations, null, 2)};\n`;
fs.writeFileSync(path.join(__dirname, "..", "lib", "migrations.generated.ts"), out, "utf8");
console.log(`✔ ${migrations.length} migración(es) incluidas: ${migrations.map((m) => m.name).join(", ")}`);
