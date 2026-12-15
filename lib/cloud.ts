import "server-only";
import type { PrismaClient } from "@prisma/client";
import { createPrisma, type CloudConfig } from "./db";
import { deviceGet, deviceSet } from "./device";
import { migrateClient } from "./migrate";

/**
 * "Sincronizar entre dispositivos": usar una base de datos en la nube (Turso) en lugar de la de este PC.
 *  - testCloud: comprueba la conexión y si la nube ya tiene cuentas.
 *  - uploadToCloud: copia TODOS los datos de este PC a una nube vacía (la base de datos local no se toca:
 *    queda como copia de seguridad).
 */

export function normalizeCloud(input: { url?: string; token?: string }): CloudConfig | string {
  const url = (input.url ?? "").trim();
  const token = (input.token ?? "").trim();
  if (!/^(libsql|https):\/\/[a-z0-9.-]+$/i.test(url.replace(/\/+$/, ""))) return "La dirección debe ser la de Turso (empieza por libsql://)";
  if (token.length < 20) return "Falta el token de acceso";
  return { url: url.replace(/\/+$/, ""), token };
}

/** Conecta, aplica las migraciones que falten y cuenta las cuentas que hay. */
export async function testCloud(cfg: CloudConfig): Promise<{ users: number; ms: number }> {
  const t0 = Date.now();
  const remote = createPrisma(cfg);
  try {
    await remote.$queryRawUnsafe("SELECT 1");
    await migrateClient(remote);
    const users = await remote.user.count();
    return { users, ms: Date.now() - t0 };
  } finally {
    await remote.$disconnect().catch(() => undefined);
  }
}

/** Errores de conexión en algo que se entienda. */
export function cloudError(e: unknown): string {
  const m = String((e as Error)?.message ?? e);
  if (/401|403|unauthori[sz]ed|forbidden|jwt|token/i.test(m)) return "Turso no acepta el token (¿lo has copiado entero? ¿es de esta base de datos?)";
  if (/404|not found|ENOTFOUND|getaddrinfo/i.test(m)) return "No se encuentra esa base de datos (revisa la dirección)";
  if (/fetch failed|ECONN|ETIMEDOUT|network|socket/i.test(m)) return "Sin conexión con la nube (¿hay internet?)";
  return m.split("\n")[0].slice(0, 200);
}

const CHUNK = 40;

async function copyTable<T extends object>(rows: T[], insert: (data: T[]) => Promise<unknown>) {
  for (let i = 0; i < rows.length; i += CHUNK) await insert(rows.slice(i, i + CHUNK));
}

/**
 * Copia todos los datos de este PC a la nube (que debe estar vacía). Antes pasa la contraseña de
 * Moodle y la carpeta de Obsidian de cada usuario a los ajustes de ESTE PC (no suben a la nube).
 */
export async function uploadToCloud(local: PrismaClient, cfg: CloudConfig): Promise<Record<string, number>> {
  const remote = createPrisma(cfg);
  try {
    await migrateClient(remote);
    if ((await remote.user.count()) > 0) throw new Error("La nube ya tiene cuentas: no se sube nada para no mezclar datos");

    const settings = await local.userSettings.findMany();
    for (const s of settings) {
      const d = deviceGet(s.userId);
      const patch: { moodlePassEnc?: string; vaultPath?: string } = {};
      if (d.moodlePassEnc === undefined && s.moodlePassEnc) patch.moodlePassEnc = s.moodlePassEnc;
      if (d.vaultPath === undefined && s.vaultPath) patch.vaultPath = s.vaultPath;
      if (Object.keys(patch).length) deviceSet(s.userId, patch);
    }

    const counts: Record<string, number> = {};
    const users = await local.user.findMany();
    await copyTable(users, (data) => remote.user.createMany({ data }));
    counts.users = users.length;
    await copyTable(settings.map((s) => ({ ...s, moodlePassEnc: null, vaultPath: null })), (data) => remote.userSettings.createMany({ data }));
    const sessions = await local.session.findMany({ where: { expiresAt: { gt: new Date() } } });
    await copyTable(sessions, (data) => remote.session.createMany({ data }));
    const subjects = await local.subject.findMany();
    await copyTable(subjects, (data) => remote.subject.createMany({ data }));
    counts.subjects = subjects.length;
    const types = await local.taskType.findMany();
    await copyTable(types, (data) => remote.taskType.createMany({ data }));
    const tasks = await local.task.findMany();
    await copyTable(tasks, (data) => remote.task.createMany({ data }));
    counts.tasks = tasks.length;
    const notes = await local.note.findMany();
    await copyTable(notes, (data) => remote.note.createMany({ data }));
    counts.notes = notes.length;
    const logs = await local.syncLog.findMany({ orderBy: { startedAt: "desc" }, take: 200 });
    await copyTable(logs, (data) => remote.syncLog.createMany({ data }));
    const grades = await local.grade.findMany();
    await copyTable(grades, (data) => remote.grade.createMany({ data }));
    counts.grades = grades.length;
    const notifications = await local.notification.findMany();
    await copyTable(notifications, (data) => remote.notification.createMany({ data }));
    const classNotes = await local.classNote.findMany();
    await copyTable(classNotes, (data) => remote.classNote.createMany({ data }));
    // Imágenes de una en una (pueden pesar varios MB)
    const files = await local.userFile.findMany();
    for (const f of files) await remote.userFile.create({ data: f });
    return counts;
  } finally {
    await remote.$disconnect().catch(() => undefined);
  }
}
