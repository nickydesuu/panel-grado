/**
 * Crea o actualiza las tablas de la base de datos común en Supabase (supabase/schema.sql).
 * Usa la cadena de conexión SECRETA de .supabase.env (SUPABASE_DB_URL), que nunca va en la app.
 *   node scripts/supabase-setup.cjs
 */
const fs = require("fs");
const path = require("path");
const { Client } = require("pg");

const env = Object.fromEntries(
  fs.readFileSync(path.join(__dirname, "..", ".supabase.env"), "utf8").split(/\r?\n/)
    .filter((l) => /^[A-Z_]+=/.test(l)).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim()]),
);
(async () => {
  const db = new Client({ connectionString: env.SUPABASE_DB_URL, ssl: { rejectUnauthorized: false } });
  await db.connect();
  await db.query(fs.readFileSync(path.join(__dirname, "..", "supabase", "schema.sql"), "utf8"));
  const { rows } = await db.query(`select tablename, rowsecurity from pg_tables where schemaname = 'public' order by tablename`);
  console.log("✔ tablas:", rows.map((r) => `${r.tablename}${r.rowsecurity ? " (RLS)" : " (¡SIN RLS!)"}`).join(", "));
  await db.end();
})().catch((e) => { console.error("✖", e.message); process.exit(1); });
