/**
 * Publica una versión nueva en GitHub Releases (las apps instaladas la encuentran solas).
 *   1. Sube "version" en package.json (p. ej. 1.1.0 → 1.1.1) y haz commit.
 *   2. npm run release
 * Crea y sube la etiqueta vX.Y.Z (GitHub la exige antes de publicar), compila y sube el instalador
 * + latest.yml usando la sesión de GitHub CLI (gh auth login).
 */
const { execFileSync } = require("child_process");
const { version } = require("../package.json");
const GH = process.env.GH_PATH || "C:/Program Files/GitHub CLI/gh.exe";
const run = (cmd, args, opts = {}) => execFileSync(cmd, args, { stdio: "inherit", shell: process.platform === "win32" && cmd === "npm", ...opts });
const out = (cmd, args) => execFileSync(cmd, args, { encoding: "utf8" }).trim();

const tag = `v${version}`;
if (out("git", ["status", "--porcelain"])) throw new Error("Hay cambios sin commit: haz commit antes de publicar.");
if (!out("git", ["tag", "--list", tag])) run("git", ["tag", tag]);
run("git", ["push", "origin", "HEAD", tag]);

process.env.GH_TOKEN = out(GH, ["auth", "token"]);
run("npm", ["run", "build"]);
run("npx", ["electron-builder", "--win", "nsis", "--publish", "always"], { shell: true });
console.log(`✔ ${tag} publicada: https://github.com/nickydesuu/panel-grado/releases/tag/${tag}`);
