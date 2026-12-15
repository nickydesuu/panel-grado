import "server-only";
import { existsSync } from "node:fs";
import { mkdir, readFile, rename, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { prisma } from "./db";
import { devicePrefs, getSettings } from "./settings";

/**
 * Copia de los Apuntes en la bóveda de Obsidian de cada usuario (Ajustes → Obsidian → carpeta/Apuntes).
 * Sigue las normas de la bóveda: plantilla Apunte.md, enlace [[a su módulo]],
 * línea en "Indice Apuntes" y nunca borra: al eliminar, mueve el .md a .trash/.
 *
 * El texto del apunte va entre dos marcas invisibles en Obsidian
 * (<!-- panel:inicio --> ... <!-- panel:fin -->) para poder traer al panel lo que edites allí.
 */

const FOLDER = "Apuntes";
const INDEX = "Indice Apuntes.md";
const START = "<!-- panel:inicio -->";
const END = "<!-- panel:fin -->";

/** Carpeta de la bóveda del usuario (o null si no la ha configurado o ya no existe). */
export async function vaultRoot(userId: string): Promise<string | null> {
  const v = devicePrefs(userId, await getSettings(userId)).vaultPath?.trim();
  return v && existsSync(v) ? v : null;
}

/** Nota de módulo a la que enlaza un apunte: la que elija el usuario en la asignatura, o su nombre. */
const moduleOf = (s: { vaultModule: string | null; name: string } | null) => (s ? s.vaultModule?.trim() || s.name : null);

// Una operación cada vez por nota (el editor guarda a menudo y no queremos dos renombrados a la vez).
const locks = new Map<string, Promise<unknown>>();
function serial<T>(id: string, fn: () => Promise<T>): Promise<T> {
  const run = (locks.get(id) ?? Promise.resolve()).catch(() => undefined).then(fn);
  locks.set(id, run);
  return run.finally(() => { if (locks.get(id) === run) locks.delete(id); });
}

/** Nombre de archivo válido en Windows y en enlaces de Obsidian. */
function safeName(title: string): string {
  return title
    .replace(/[\\/:*?"<>|#^[\]]/g, "-")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[. ]+$/, "")
    .slice(0, 120);
}

const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Madrid" }).format(new Date());

function render(p: { id: string; title: string; content: string; module: string | null; fecha: string }): string {
  const mod = p.module ? `"[[${p.module}]]"` : "";
  return [
    "---",
    "tipo: apunte",
    `modulo: ${mod}`,
    `fecha: ${p.fecha}`,
    "origen: panel",
    `panel_id: ${p.id}`,
    "---",
    `# ${p.title}`,
    "",
    p.module ? `Modulo: [[${p.module}]]` : "Modulo: (sin asignatura)",
    "",
    START,
    p.content.replace(/\r\n/g, "\n"),
    END,
    "",
    "---",
    "Volver a [[Indice Apuntes]]",
    "",
  ].join("\n");
}

async function belongsTo(file: string, id: string): Promise<boolean> {
  try {
    return (await readFile(file, "utf8")).includes(`panel_id: ${id}`);
  } catch {
    return false;
  }
}

/** Elige "Título.md", o "Título (2).md"... si ya existe una nota que no es de este apunte. */
async function freePath(dir: string, base: string, id: string): Promise<string> {
  for (let n = 1; ; n++) {
    const file = path.join(dir, `${base}${n > 1 ? ` (${n})` : ""}.md`);
    if (!existsSync(file) || (await belongsTo(file, id))) return file;
  }
}

/* --------------------------- índice --------------------------- */

async function updateIndex(root: string, oldName: string | null, newName: string | null, module: string | null) {
  const file = path.join(root, FOLDER, INDEX);
  let text = existsSync(file) ? await readFile(file, "utf8") : "# Apuntes\n\nVolver a [[Inicio]]\n\n## Lista\n";
  const lineFor = (name: string) => `- [[${name}]]${module ? ` — [[${module}]]` : ""}`;
  const lines = text.split("\n");
  const isLine = (l: string, name: string) => l.startsWith(`- [[${name}]]`) && (l.length === `- [[${name}]]`.length || l[`- [[${name}]]`.length] === " ");
  const oldIdx = oldName ? lines.findIndex((l) => isLine(l, oldName)) : -1;
  if (newName) {
    const newIdx = lines.findIndex((l) => isLine(l, newName));
    if (oldIdx >= 0) lines[oldIdx] = lineFor(newName);
    else if (newIdx >= 0) lines[newIdx] = lineFor(newName);
    else {
      while (lines.length && lines[lines.length - 1].trim() === "") lines.pop();
      lines.push(lineFor(newName), "");
    }
  } else if (oldIdx >= 0) {
    lines.splice(oldIdx, 1);
  }
  text = lines.join("\n");
  await writeFile(file, text, "utf8");
}

/* --------------------------- exportar --------------------------- */

export interface VaultResult {
  status: "ok" | "off" | "skip" | "error";
  path?: string | null;
  message?: string;
}

/** Escribe (o renombra) el .md de una nota. Las notas sin título esperan a tenerlo. */
export function exportNote(id: string): Promise<VaultResult> {
  return serial(id, async () => {
    const note = await prisma.note.findUnique({ where: { id }, include: { subject: true } });
    if (!note) return { status: "skip" as const };
    const root = await vaultRoot(note.userId);
    if (!root) return { status: "off" as const };
    const base = safeName(note.title);
    if (!base) return { status: "skip" as const, message: "Pon un título para guardarla en Obsidian" };
    try {
      const dir = path.join(root, FOLDER);
      await mkdir(dir, { recursive: true });
      const module = moduleOf(note.subject);
      const oldAbs = note.vaultPath ? path.join(root, note.vaultPath) : null;
      const oldName = note.vaultPath ? path.basename(note.vaultPath, ".md") : null;

      let target = await freePath(dir, base, id);
      // Mismo nombre que ya tenía → no hace falta renombrar
      if (oldAbs && path.basename(oldAbs, ".md").replace(/ \(\d+\)$/, "") === base && existsSync(oldAbs)) target = oldAbs;
      if (oldAbs && oldAbs !== target && existsSync(oldAbs)) await rename(oldAbs, target);

      const fecha = existsSync(target)
        ? ((await readFile(target, "utf8")).match(/^fecha: (\d{4}-\d{2}-\d{2})/m)?.[1] ?? today())
        : today();
      await writeFile(target, render({ id, title: note.title, content: note.content, module, fecha }), "utf8");
      const newName = path.basename(target, ".md");
      await updateIndex(root, oldName, newName, module);

      const rel = path.relative(root, target);
      const { mtimeMs } = await stat(target);
      await prisma.note.update({ where: { id }, data: { vaultPath: rel, vaultMtime: mtimeMs } });
      return { status: "ok" as const, path: rel };
    } catch (e) {
      console.error("[vault]", e);
      return { status: "error" as const, message: (e as Error).message };
    }
  });
}

/** Al borrar en el panel: el .md va a la papelera de Obsidian (.trash/), no se elimina. */
export function trashNote(userId: string, id: string, vaultPath: string | null): Promise<VaultResult> {
  return serial(id, async () => {
    const root = await vaultRoot(userId);
    if (!root || !vaultPath) return { status: "off" as const };
    try {
      const abs = path.join(root, vaultPath);
      if (existsSync(abs)) {
        const trash = path.join(root, ".trash");
        await mkdir(trash, { recursive: true });
        await rename(abs, await freePath(trash, path.basename(abs, ".md"), id));
      }
      await updateIndex(root, path.basename(vaultPath, ".md"), null, null);
      return { status: "ok" as const };
    } catch (e) {
      console.error("[vault]", e);
      return { status: "error" as const, message: (e as Error).message };
    }
  });
}

/* --------------------------- importar --------------------------- */

/** Si editaste un apunte en Obsidian, trae el texto (y el título) al panel. Se llama al cargar el panel. */
export async function importVaultEdits(userId: string): Promise<void> {
  const root = await vaultRoot(userId);
  if (!root) return;
  const notes = await prisma.note.findMany({ where: { userId, vaultPath: { not: null } } });
  for (const n of notes) {
    try {
      const abs = path.join(root, n.vaultPath!);
      if (!existsSync(abs)) continue;
      const { mtimeMs } = await stat(abs);
      if (n.vaultMtime && mtimeMs <= n.vaultMtime + 1000) continue; // no lo has tocado en Obsidian
      const text = (await readFile(abs, "utf8")).replace(/\r\n/g, "\n");
      const s = text.indexOf(START);
      const e = text.indexOf(END);
      const content = s >= 0 && e > s ? text.slice(s + START.length, e).replace(/^\n/, "").replace(/\n$/, "") : n.content;
      const title = text.match(/^# (.+)$/m)?.[1]?.trim() || n.title;
      await prisma.note.update({ where: { id: n.id }, data: { content, title, vaultMtime: mtimeMs } });
    } catch (e) {
      console.error("[vault] import", e);
    }
  }
}
