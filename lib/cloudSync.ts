import "server-only";
import { createClient, type Session, type SupabaseClient } from "@supabase/supabase-js";
import { SUPABASE_ANON_KEY, SUPABASE_URL, cloudConfigured } from "./cloudConfig";
import { prisma } from "./db";
import { deviceGet, deviceSet } from "./device";
import { decryptSecret, encryptSecret } from "./secret";

/**
 * Sincronización automática con la base de datos común (Supabase).
 *
 * Cada PC trabaja con SU base de datos local (la app funciona igual sin internet). Para cada cuenta
 * enlazada a la nube, cada poco:
 *   1) BAJA lo que ha cambiado en la nube desde la última vez (según "syncedAt", que pone el servidor)
 *      y lo guarda aquí si es más nuevo que lo de aquí (gana el último cambio, por "updatedAt").
 *   2) SUBE lo que ha cambiado aquí desde la última subida, y los borrados (tabla _sync_deleted,
 *      que rellenan triggers de SQLite, también en borrados en cascada).
 * Si dos PC crean la misma tarea de Moodle (mismo moodleId) con ids distintos, se queda una.
 *
 * En la nube cada fila lleva userId = el usuario de Supabase; aquí, el id local de la cuenta.
 */

const OVERLAP_MS = 10_000; // se vuelve a pedir un poco hacia atrás por si una escritura llegó tarde
const PAGE = 500;

type Row = Record<string, unknown>;
interface Def {
  local: string; // modelo de Prisma
  remote: string; // tabla en Supabase
  pk: string[];
  dates: string[];
  bytes?: string[];
  localOnly?: string[]; // campos que no salen de este PC
  unique?: string[][]; // claves únicas (además del id) para fusionar duplicados
  subjectFk?: boolean;
}

const DEFS: Def[] = [
  { local: "subject", remote: "Subject", pk: ["id"], dates: ["createdAt", "updatedAt"], unique: [["code"], ["moodleCourseId"]] },
  { local: "taskType", remote: "TaskType", pk: ["id"], dates: ["createdAt", "updatedAt"], unique: [["name"]] },
  { local: "task", remote: "Task", pk: ["id"], dates: ["dueAt", "completedAt", "createdAt", "updatedAt"], unique: [["icalUid"], ["moodleId"]], subjectFk: true },
  { local: "note", remote: "Note", pk: ["id"], dates: ["createdAt", "updatedAt"], localOnly: ["vaultMtime"], subjectFk: true },
  { local: "grade", remote: "Grade", pk: ["id"], dates: ["submittedAt", "gradedAt", "createdAt", "updatedAt"], unique: [["itemId"]], subjectFk: true },
  { local: "notification", remote: "Notification", pk: ["id"], dates: ["createdAt", "updatedAt"], unique: [["moodleId"]] },
  { local: "classNote", remote: "ClassNote", pk: ["id"], dates: ["createdAt", "updatedAt"] },
  { local: "userFile", remote: "UserFile", pk: ["userId", "kind"], dates: ["updatedAt"], bytes: ["data"] },
];
const SETTINGS_LOCAL_ONLY = ["moodlePassEnc", "vaultPath"];
const SETTINGS_DATES = ["createFrom", "updatedAt"];

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const model = (name: string) => (prisma as any)[name];

export class CloudAuthError extends Error {}

/* ------------------------------------------------------------------ clientes y sesión */

export function anonClient(): SupabaseClient {
  if (!cloudConfigured()) throw new Error("La sincronización no está configurada en esta versión");
  return createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

/** Cliente que actúa como el usuario (las reglas RLS solo le dejan ver lo suyo). */
function clientFor(session: Session): SupabaseClient {
  return createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { headers: { Authorization: `Bearer ${session.access_token}` } },
  });
}

export function saveSession(userId: string, session: Session) {
  deviceSet(userId, { cloud: { refreshTokenEnc: encryptSecret(session.refresh_token), lastError: null } });
}

/** Renueva la sesión de Supabase guardada en este PC (el token de renovación cambia cada vez). */
export async function sessionFor(userId: string): Promise<Session> {
  const rt = decryptSecret(deviceGet(userId).cloud?.refreshTokenEnc);
  if (!rt) throw new CloudAuthError("Inicia sesión otra vez para sincronizar");
  const { data, error } = await anonClient().auth.refreshSession({ refresh_token: rt });
  if (error || !data.session) {
    if (error && isNetwork(error)) throw error;
    deviceSet(userId, { cloud: { refreshTokenEnc: null } });
    throw new CloudAuthError("La sesión de la nube ha caducado: vuelve a entrar con tu contraseña");
  }
  saveSession(userId, data.session);
  return data.session;
}

export function isNetwork(e: unknown): boolean {
  const m = String((e as Error)?.message ?? e) + String((e as { name?: string })?.name ?? "");
  return /fetch failed|network|ENOTFOUND|ECONN|ETIMEDOUT|EAI_AGAIN|AuthRetryableFetchError|socket|timeout/i.test(m);
}

/* ------------------------------------------------------------------ conversión */

const toHex = (b: Uint8Array) => "\\x" + Buffer.from(b).toString("hex");
function fromHex(v: unknown): Uint8Array {
  const s = String(v ?? "");
  return new Uint8Array(Buffer.from(s.startsWith("\\x") ? s.slice(2) : s, s.startsWith("\\x") ? "hex" : "base64"));
}

function toRemote(d: Pick<Def, "dates" | "bytes" | "localOnly">, r: Row, cloudId: string): Row {
  const out: Row = {};
  for (const [k, v] of Object.entries(r)) {
    if (d.localOnly?.includes(k)) continue;
    if (k === "userId") out.userId = cloudId;
    else if (v instanceof Date) out[k] = v.toISOString();
    else if (d.bytes?.includes(k)) out[k] = toHex(v as Uint8Array);
    else out[k] = v;
  }
  return out;
}

function toLocal(d: Pick<Def, "dates" | "bytes" | "localOnly">, r: Row, userId: string): Row {
  const out: Row = {};
  for (const [k, v] of Object.entries(r)) {
    if (k === "syncedAt" || d.localOnly?.includes(k)) continue;
    if (k === "userId") out.userId = userId;
    else if (d.dates.includes(k)) out[k] = v == null ? null : new Date(String(v));
    else if (d.bytes?.includes(k)) out[k] = fromHex(v);
    else out[k] = v;
  }
  return out;
}

const keyOf = (d: Def, r: Row) => d.pk.map((k) => (k === "userId" ? "" : String(r[k]))).join(":");
const pkWhere = (d: Def, r: Row) =>
  d.pk.length === 1 ? { [d.pk[0]]: r[d.pk[0]] } : { [d.pk.join("_")]: Object.fromEntries(d.pk.map((k) => [k, r[k]])) };

/* ------------------------------------------------------------------ bajar */

async function fetchSince(client: SupabaseClient, table: string, cloudId: string, since: string | null, idCol = "userId") {
  const rows: Row[] = [];
  const from = since ? new Date(new Date(since).getTime() - OVERLAP_MS).toISOString() : "1970-01-01T00:00:00Z";
  for (let i = 0; ; i += PAGE) {
    const { data, error } = await client.from(table).select("*").eq(idCol, cloudId).gt("syncedAt", from).order("syncedAt").range(i, i + PAGE - 1);
    if (error) throw new Error(`${table}: ${error.message}`);
    rows.push(...(data as Row[]));
    if (!data || data.length < PAGE) break;
  }
  return rows;
}

const newer = (a: unknown, b: unknown) => new Date(String(a)).getTime() > new Date(String(b)).getTime();
const maxSynced = (rows: Row[], prev: string | null) =>
  rows.reduce<string | null>((m, r) => (!m || newer(r.syncedAt, m) ? String(r.syncedAt) : m), prev);

async function pull(userId: string, cloudId: string, client: SupabaseClient, cursors: Record<string, string>) {
  const pulled = new Set<string>(); // "Tabla:clave:updatedAt" bajadas en esta vuelta (no se vuelven a subir)
  let changed = 0;

  // Perfil (nombre y curso)
  const prof = await fetchSince(client, "User", cloudId, cursors.User ?? null, "id");
  const me = await prisma.user.findUnique({ where: { id: userId } });
  for (const r of prof) {
    if (me && !newer(r.updatedAt, me.updatedAt)) continue;
    await prisma.user.update({ where: { id: userId }, data: { displayName: String(r.displayName ?? ""), course: String(r.course ?? ""), updatedAt: new Date(String(r.updatedAt)) } });
    pulled.add(`User::${new Date(String(r.updatedAt)).getTime()}`);
    changed++;
  }
  cursors.User = maxSynced(prof, cursors.User ?? null) ?? cursors.User;

  // Ajustes
  const st = await fetchSince(client, "UserSettings", cloudId, cursors.UserSettings ?? null);
  for (const r of st) {
    const local = await prisma.userSettings.findUnique({ where: { userId } });
    if (local && !newer(r.updatedAt, local.updatedAt)) continue;
    const data = toLocal({ dates: SETTINGS_DATES, localOnly: SETTINGS_LOCAL_ONLY }, r, userId);
    await prisma.userSettings.upsert({ where: { userId }, create: data as never, update: data as never });
    pulled.add(`UserSettings::${new Date(String(r.updatedAt)).getTime()}`);
    changed++;
  }
  cursors.UserSettings = maxSynced(st, cursors.UserSettings ?? null) ?? cursors.UserSettings;

  // Tablas
  for (const d of DEFS) {
    const rows = await fetchSince(client, d.remote, cloudId, cursors[d.remote] ?? null);
    for (const r of rows) {
      const data = toLocal(d, r, userId);
      const where = pkWhere(d, data);
      const local = await model(d.local).findUnique({ where });
      if (local && !newer(data.updatedAt, local.updatedAt)) continue;
      // Misma tarea/asignatura/nota creada en dos PC con ids distintos: se queda la de la nube
      for (const u of d.unique ?? []) {
        if (u.some((k) => data[k] == null)) continue;
        await model(d.local).deleteMany({ where: { userId, ...Object.fromEntries(u.map((k) => [k, data[k]])), NOT: { id: data.id } } });
      }
      if (d.subjectFk && data.subjectId && !(await prisma.subject.findUnique({ where: { id: String(data.subjectId) }, select: { id: true } }))) {
        data.subjectId = null;
      }
      await model(d.local).upsert({ where, create: data, update: data });
      pulled.add(`${d.remote}:${keyOf(d, data)}:${(data.updatedAt as Date).getTime()}`);
      changed++;
    }
    cursors[d.remote] = maxSynced(rows, cursors[d.remote] ?? null) ?? cursors[d.remote];
  }

  // Borrados hechos en otros PC
  const dels = await fetchSince(client, "Deleted", cloudId, cursors.Deleted ?? null);
  for (const r of dels) {
    const d = DEFS.find((x) => x.remote === r.tbl);
    if (!d) continue;
    const rowKey = String(r.rowKey);
    if (d.local === "userFile") await prisma.userFile.deleteMany({ where: { userId, kind: rowKey } });
    else await model(d.local).deleteMany({ where: { userId, id: rowKey } });
    // El trigger lo apunta como borrado "de aquí": no hace falta volver a subirlo
    await prisma.$executeRawUnsafe(`DELETE FROM "_sync_deleted" WHERE "tbl" = ? AND "rowKey" = ?`, d.remote, d.local === "userFile" ? `${userId}:${rowKey}` : rowKey);
    changed++;
  }
  cursors.Deleted = maxSynced(dels, cursors.Deleted ?? null) ?? cursors.Deleted;

  return { pulled, changed };
}

/* ------------------------------------------------------------------ subir */

async function upsertChunks(client: SupabaseClient, table: string, rows: Row[], onConflict: string, size = 200) {
  for (let i = 0; i < rows.length; i += size) {
    const { error } = await client.from(table).upsert(rows.slice(i, i + size), { onConflict });
    if (error) throw new Error(`${table}: ${error.message}`);
  }
}

async function push(userId: string, cloudId: string, client: SupabaseClient, since: number, skip: Set<string>) {
  const sinceDate = new Date(since);
  let sent = 0;

  const me = await prisma.user.findUnique({ where: { id: userId } });
  if (me && me.updatedAt > sinceDate && !skip.has(`User::${me.updatedAt.getTime()}`)) {
    await upsertChunks(client, "User", [{ id: cloudId, displayName: me.displayName, course: me.course, createdAt: me.createdAt.toISOString(), updatedAt: me.updatedAt.toISOString() }], "id");
    sent++;
  }
  const st = await prisma.userSettings.findUnique({ where: { userId } });
  if (st && st.updatedAt > sinceDate && !skip.has(`UserSettings::${st.updatedAt.getTime()}`)) {
    const row = toRemote({ dates: SETTINGS_DATES }, st as unknown as Row, cloudId);
    for (const k of SETTINGS_LOCAL_ONLY) row[k] = null;
    await upsertChunks(client, "UserSettings", [row], "userId");
    sent++;
  }

  for (const d of DEFS) {
    const rows: Row[] = await model(d.local).findMany({ where: { userId, updatedAt: { gt: sinceDate } } });
    const out = rows
      .filter((r) => !skip.has(`${d.remote}:${keyOf(d, r)}:${(r.updatedAt as Date).getTime()}`))
      .map((r) => toRemote(d, r, cloudId));
    if (out.length) await upsertChunks(client, d.remote, out, d.pk.join(","), d.bytes ? 1 : 200);
    sent += out.length;
  }

  // Borrados de aquí
  const dels = await prisma.$queryRawUnsafe<{ tbl: string; rowKey: string }[]>(`SELECT "tbl", "rowKey" FROM "_sync_deleted" WHERE "userId" = ?`, userId);
  for (const tbl of [...new Set(dels.map((x) => x.tbl))]) {
    const keys = dels.filter((x) => x.tbl === tbl).map((x) => x.rowKey);
    const remoteKeys = tbl === "UserFile" ? keys.map((k) => k.split(":").pop()!) : keys;
    for (let i = 0; i < remoteKeys.length; i += 200) {
      const part = remoteKeys.slice(i, i + 200);
      const q = client.from(tbl).delete().eq("userId", cloudId);
      const { error } = await (tbl === "UserFile" ? q.in("kind", part) : q.in("id", part));
      if (error) throw new Error(`${tbl}: ${error.message}`);
      const { error: e2 } = await client.from("Deleted").upsert(part.map((rowKey) => ({ userId: cloudId, tbl, rowKey, deletedAt: new Date().toISOString() })), { onConflict: "userId,tbl,rowKey" });
      if (e2) throw new Error(`Deleted: ${e2.message}`);
    }
    for (const k of keys) await prisma.$executeRawUnsafe(`DELETE FROM "_sync_deleted" WHERE "tbl" = ? AND "rowKey" = ?`, tbl, k);
    sent += keys.length;
  }
  return sent;
}

/** ¿Hay algo de aquí sin subir? (consulta barata, para no llamar a la nube si no hace falta) */
async function hasLocalChanges(userId: string, since: number): Promise<boolean> {
  const sinceDate = new Date(since);
  const [{ n }] = await prisma.$queryRawUnsafe<{ n: number | bigint }[]>(`SELECT COUNT(*) AS n FROM "_sync_deleted" WHERE "userId" = ?`, userId);
  if (Number(n) > 0) return true;
  if ((await prisma.user.count({ where: { id: userId, updatedAt: { gt: sinceDate } } })) > 0) return true;
  if ((await prisma.userSettings.count({ where: { userId, updatedAt: { gt: sinceDate } } })) > 0) return true;
  for (const d of DEFS) if ((await model(d.local).count({ where: { userId, updatedAt: { gt: sinceDate } } })) > 0) return true;
  return false;
}

/* ------------------------------------------------------------------ una vuelta completa */

export interface CloudStatus {
  configured: boolean;
  linked: boolean; // la cuenta está en la nube
  signedIn: boolean; // y este PC tiene sesión para sincronizar
  email: string | null;
  lastSyncAt: string | null;
  lastError: string | null;
}

export async function cloudStatus(userId: string): Promise<CloudStatus> {
  const u = await prisma.user.findUnique({ where: { id: userId }, select: { email: true, cloudId: true } });
  const c = deviceGet(userId).cloud ?? {};
  return {
    configured: cloudConfigured(),
    linked: Boolean(u?.cloudId),
    signedIn: Boolean(u?.cloudId && c.refreshTokenEnc),
    email: u?.email ?? null,
    lastSyncAt: c.lastSyncAt ?? null,
    lastError: c.lastError ?? null,
  };
}

const running = new Map<string, Promise<{ pulled: number; pushed: number }>>();
const lastFull = new Map<string, number>();

/**
 * Sincroniza una cuenta. `full` = bajar y subir; si no, solo se llama a la nube si hay cambios
 * aquí o si hace más de 2 minutos de la última bajada.
 */
export function syncCloudUser(userId: string, opts: { full?: boolean } = {}) {
  let p = running.get(userId);
  if (!p) {
    p = doSync(userId, opts.full ?? true).finally(() => running.delete(userId));
    running.set(userId, p);
  }
  return p;
}

async function doSync(userId: string, full: boolean) {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { cloudId: true } });
  const dev = deviceGet(userId).cloud ?? {};
  if (!cloudConfigured() || !user?.cloudId || !dev.refreshTokenEnc) return { pulled: 0, pushed: 0 };
  const lastPushAt = dev.lastPushAt ?? 0;
  const due = full || Date.now() - (lastFull.get(userId) ?? 0) > 120_000 || (await hasLocalChanges(userId, lastPushAt));
  if (!due) return { pulled: 0, pushed: 0 };

  const startedAt = Date.now();
  try {
    const session = await sessionFor(userId);
    if (session.user.id !== user.cloudId) throw new CloudAuthError("Esta sesión es de otra cuenta");
    const client = clientFor(session);
    const cursors = { ...(deviceGet(userId).cloud?.cursors ?? {}) };
    const { pulled, changed } = await pull(userId, user.cloudId, client, cursors);
    deviceSet(userId, { cloud: { cursors } });
    const pushed = await push(userId, user.cloudId, client, lastPushAt, pulled);
    lastFull.set(userId, Date.now());
    deviceSet(userId, { cloud: { lastPushAt: startedAt, lastSyncAt: new Date().toISOString(), lastError: null } });
    if (changed || pushed) console.log(`[nube] ${userId}: ↓${changed} ↑${pushed}`);
    return { pulled: changed, pushed };
  } catch (e) {
    const msg = isNetwork(e) ? "Sin conexión con la nube" : String((e as Error).message ?? e).slice(0, 200);
    deviceSet(userId, { cloud: { lastError: msg } });
    if (!isNetwork(e)) console.error("[nube]", userId, e);
    throw e;
  }
}

/** Para el programador: todas las cuentas de este PC enlazadas a la nube. */
export async function syncAllCloudUsers(full = false) {
  if (!cloudConfigured()) return;
  const users = await prisma.user.findMany({ where: { cloudId: { not: null } }, select: { id: true } });
  for (const u of users) {
    if (!deviceGet(u.id).cloud?.refreshTokenEnc) continue;
    await syncCloudUser(u.id, { full }).catch(() => undefined);
  }
}
