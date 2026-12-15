/**
 * Publica una versión nueva en GitHub Releases (las apps instaladas la encuentran solas).
 *   1. Sube "version" en package.json (p. ej. 1.2.0 → 1.2.1) y haz commit.
 *   2. npm run release            (o: npm run release -- "Qué hay de nuevo")
 * Compila el instalador SIN publicar y luego crea la release de una vez con GitHub CLI
 * (etiqueta vX.Y.Z + latest.yml + .exe + .blockmap). Así no se duplican releases: si
 * electron-builder publica él mismo, sube los archivos en paralelo y cada uno crea la suya.
 */
const { execFileSync } = require("child_process");
const path = require("path");
const { version } = require("../package.json");
const GH = process.env.GH_PATH || "C:/Program Files/GitHub CLI/gh.exe";
const REPO = "nickydesuu/panel-grado";
const run = (cmd, args) => execFileSync(cmd, args, { stdio: "inherit", shell: cmd === "npm" || cmd === "npx" });
const out = (cmd, args) => execFileSync(cmd, args, { encoding: "utf8" }).trim();

const tag = `v${version}`;
const notes = process.argv[2] || `Panel Grado ${version}`;
if (out("git", ["status", "--porcelain"])) throw new Error("Hay cambios sin commit: haz commit antes de publicar.");
if (out(GH, ["release", "list", "-R", REPO, "--json", "tagName", "--jq", ".[].tagName"]).split("\n").includes(tag)) {
  throw new Error(`La release ${tag} ya existe: sube "version" en package.json.`);
}
if (!out("git", ["tag", "--list", tag])) run("git", ["tag", tag]);
run("git", ["push", "origin", "HEAD", tag]);

run("npm", ["run", "build"]);
run("npx", ["electron-builder", "--win", "nsis", "--publish", "never"]);

const dist = (f) => path.join(__dirname, "..", "dist", f);
run(GH, [
  "release", "create", tag, "-R", REPO, "--title", version, "--notes", notes, "--latest",
  dist("latest.yml"), dist(`Panel-Grado-Setup-${version}.exe`), dist(`Panel-Grado-Setup-${version}.exe.blockmap`),
]);
console.log(`✔ ${tag} publicada: https://github.com/${REPO}/releases/tag/${tag}`);
