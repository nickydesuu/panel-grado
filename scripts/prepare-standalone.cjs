/**
 * Después de `next build`: completa .next/standalone para que funcione solo dentro de la app.
 *  - Copia .next/static y public (el servidor autónomo no los copia por su cuenta).
 *  - Quita los .env copiados (la app pone su propia configuración al arrancar).
 *  - Comprueba que está el motor de Prisma.
 */
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
const sa = path.join(root, ".next", "standalone");
if (!fs.existsSync(path.join(sa, "server.js"))) {
  console.error("✖ No existe .next/standalone/server.js (¿falta output: 'standalone' en next.config?)");
  process.exit(1);
}

fs.cpSync(path.join(root, ".next", "static"), path.join(sa, ".next", "static"), { recursive: true });
fs.cpSync(path.join(root, "public"), path.join(sa, "public"), { recursive: true });
for (const f of [".env", ".env.local", ".env.production"]) fs.rmSync(path.join(sa, f), { force: true });
// Base de datos y datos de desarrollo: nunca dentro de la app
fs.rmSync(path.join(sa, "prisma", "dev-app.db"), { force: true });
fs.rmSync(path.join(sa, "data"), { recursive: true, force: true });

const engine = path.join(sa, "node_modules", ".prisma", "client");
const dll = fs.existsSync(engine) && fs.readdirSync(engine).find((f) => f.endsWith(".dll.node"));
if (!dll) {
  console.error("✖ Falta el motor de Prisma en .next/standalone/node_modules/.prisma/client");
  process.exit(1);
}

// Limpieza: cosas que el rastreo mete pero el servidor NUNCA carga (Electron va aparte; Prisma solo usa SQLite).
const prune = ["electron", "typescript", "prisma", "@prisma/engines", "esbuild", "@esbuild", "tsx", "electron-builder", "app-builder-bin"];
let freed = 0;
const sizeOf = (p) => { let s = 0; for (const e of fs.readdirSync(p, { withFileTypes: true, recursive: true })) if (e.isFile()) s += fs.statSync(path.join(e.parentPath ?? e.path, e.name)).size; return s; };
for (const m of prune) {
  const p = path.join(sa, "node_modules", m);
  if (fs.existsSync(p)) { freed += sizeOf(p); fs.rmSync(p, { recursive: true, force: true }); }
}
const runtime = path.join(sa, "node_modules", "@prisma", "client", "runtime");
if (fs.existsSync(runtime)) {
  for (const f of fs.readdirSync(runtime)) {
    if (/(cockroachdb|postgresql|mysql|sqlserver|mongodb)/i.test(f)) { freed += fs.statSync(path.join(runtime, f)).size; fs.rmSync(path.join(runtime, f)); }
  }
}
// Código fuente que el rastreo copia pero el servidor compilado (.next) no necesita
for (const f of ["app", "components", "lib", "electron", "scripts", "assets", "dist", "logs",
  "instrumentation.ts", "next.config.ts", "tsconfig.json", "tsconfig.tsbuildinfo", "postcss.config.mjs",
  "README.md", "AGENTS.md", "package-lock.json", "next-env.d.ts", ".gitignore", ".env.example"]) {
  const p = path.join(sa, f);
  if (fs.existsSync(p)) { const st = fs.statSync(p); freed += st.isDirectory() ? sizeOf(p) : st.size; fs.rmSync(p, { recursive: true, force: true }); }
}
console.log(`  limpieza: ${(freed / 1048576).toFixed(0)} MB fuera`);

// Turbopack crea en .next/standalone/.next/node_modules enlaces ("junctions") con rutas ABSOLUTAS
// de este PC hacia node_modules. En otro PC no existirían: se cambian por copias reales.
const tpModules = path.join(sa, ".next", "node_modules");
if (fs.existsSync(tpModules)) {
  const relink = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isSymbolicLink()) {
        const target = fs.realpathSync(p);
        fs.rmSync(p, { recursive: true, force: true }); // quita solo el enlace
        fs.cpSync(target, p, { recursive: true, dereference: true });
        console.log(`  enlace → copia: ${path.relative(sa, p)}`);
      } else if (e.isDirectory() && e.name.startsWith("@")) relink(p);
    }
  };
  relink(tpModules);
}

// Comprobación final: no puede quedar ningún enlace simbólico
const bad = [];
(function walk(dir, depth) {
  if (depth > 6) return;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isSymbolicLink()) bad.push(path.relative(sa, p) + " → " + fs.readlinkSync(p));
    else if (e.isDirectory()) walk(p, depth + 1);
  }
})(sa, 0);
if (bad.length) {
  console.error("✖ Hay enlaces simbólicos en standalone (no se podrían llevar a otro PC):\n  " + bad.slice(0, 10).join("\n  "));
  process.exit(1);
}

// Archivos de Next imprescindibles (si faltan, la app abriría pero fallaría cada página)
for (const f of ["app-page-turbo.runtime.prod.js", "app-route-turbo.runtime.prod.js"]) {
  if (!fs.existsSync(path.join(sa, "node_modules", "next", "dist", "compiled", "next-server", f))) {
    console.error(`✖ Falta node_modules/next/dist/compiled/next-server/${f} en standalone`);
    process.exit(1);
  }
}

console.log(`✔ standalone listo (motor de Prisma: ${dll})`);
