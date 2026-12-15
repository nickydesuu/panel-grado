/**
 * Empaqueta electron/main.cjs con sus dependencias (electron-updater) en un solo archivo:
 * la app instalada no lleva node_modules para el proceso principal (ver "files" en package.json).
 */
const path = require("path");
require("esbuild").buildSync({
  entryPoints: [path.join(__dirname, "..", "electron", "main.cjs")],
  outfile: path.join(__dirname, "..", "electron-build", "main.cjs"),
  bundle: true,
  platform: "node",
  format: "cjs",
  target: "node22",
  external: ["electron"],
  logLevel: "warning",
});
console.log("✔ proceso principal empaquetado (electron-build/main.cjs)");
