/**
 * Lista los textos de la interfaz que aún no tienen traducción en lib/i18n/ca.ts o en.ts.
 *   node scripts/check-i18n.cjs          → resumen
 *   node scripts/check-i18n.cjs --json   → JSON con los que faltan
 * Recoge: llamadas t("…") / tr("…"), errores de la API ({ error: "…" }), validaciones (return "…"),
 * throw new Error("…") y las etiquetas de constantes (label: / title: / name: "…").
 */
const fs = require("fs");
const path = require("path");
const root = path.join(__dirname, "..");
const files = [];
(function walk(d) {
  for (const f of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, f.name);
    if (f.isDirectory()) { if (!["node_modules", ".next", "i18n", "electron-build", "dist", "data", "prisma"].includes(f.name)) walk(p); }
    else if (/\.(tsx?|cjs)$/.test(f.name) && !p.includes(`scripts${path.sep}`)) files.push(p);
  }
})(root);

const keys = new Set();
const ui = (s) => /^[A-ZÁÉÍÓÚÑ¿¡«(…a-z{]/.test(s) && /[a-záéíóúñ]{2}/.test(s) && !/^(https?:|\/|\.|[\w-]+\/[\w-]+$)/.test(s) && !/^[a-z]+(-[a-z0-9.\[\]/]+)+( |$)/.test(s);
const STR = `"((?:[^"\\\\]|\\\\.)+)"`;
const patterns = [
  new RegExp(`\\bt?r?\\(\\s*${STR}`, "g"), // t("…") / tr("…")
  new RegExp(`\\b(?:error|message|label|title|name|text|confirmLabel|cancelLabel):\\s*${STR}`, "g"),
  new RegExp(`\\breturn\\s+${STR}`, "g"),
  new RegExp(`new Error\\(\\s*${STR}`, "g"),
];
for (const f of [...files, path.join(root, "lib", "theme.ts")]) {
  const src = fs.readFileSync(f, "utf8");
  if (/lib[\\/]i18n\.ts$/.test(f)) continue;
  for (const re of patterns) for (const m of src.matchAll(re)) {
    let k; try { k = JSON.parse(`"${m[1]}"`); } catch { continue; }
    if (re === patterns[0] && !/\btr?\($/.test(src.slice(m.index, m.index + m[0].indexOf('"')).trim())) continue;
    if (ui(k) && /\s|[áéíóúñ¿¡…]/.test(k + " ")) keys.add(k);
  }
  // arrays / mapas de textos sueltos: ["Lunes", "Martes", …] y { 0: "Solo cuando…" }
  for (const m of src.matchAll(/(?:WEEKDAYS|STEPS)\s*=\s*\[([^\]]+)\]/g)) for (const s of m[1].matchAll(/"([^"]+)"/g)) keys.add(s[1]);
  for (const m of src.matchAll(/\d+:\s*"([^"]+)"/g)) if (ui(m[1])) keys.add(m[1]);
}
const load = (lang) => {
  const src = fs.readFileSync(path.join(root, "lib", "i18n", `${lang}.ts`), "utf8").replace(/^[\s\S]*?Record<string, string> = /, "").replace(/;\s*$/, "");
  return Function(`return (${src})`)();
};
const out = {};
for (const lang of ["ca", "en"]) {
  const d = load(lang);
  out[lang] = [...keys].filter((k) => !(k in d)).sort();
}
if (process.argv.includes("--json")) console.log(JSON.stringify(out, null, 1));
else for (const [l, miss] of Object.entries(out)) console.log(`${l}: faltan ${miss.length} de ${keys.size}`);
