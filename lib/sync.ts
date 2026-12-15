import type { Subject, Task } from "@prisma/client";
import { prisma } from "./db";
import { getHost } from "./host";
import { fetchCalendarTasks } from "./ical";
import { fetchMoodleTasks } from "./moodle";
import { getSettings, moodleConfigFor } from "./settings";
import { isLang, translate } from "./i18n";
import { decodeEntities, matchSubject, normalize } from "./subjects";
import type { ExternalTask, SyncSource, SyncTrigger } from "./types";

/**
 * Sincronización de UN usuario: su calendario (iCal) + su Moodle → base de datos.
 *
 * Reglas para no duplicar:
 *  - Cada evento iCal se identifica por su UID (Task.icalUid) y cada actividad de Moodle por
 *    "assign-<id>" / "quiz-<id>" (Task.moodleId), únicos POR USUARIO.
 *  - Si una tarea llega por una fuente y ya existe la "gemela" de la otra (misma fecha ±10 min
 *    y título parecido) se fusionan.
 * Reglas de estado:
 *  - Moodle dice "entregado" → SUBMITTED siempre.
 *  - Moodle dice "no entregado" → PENDING, salvo que la marcaras a mano.
 *  - Solo se CREAN entregas con fecha desde "createFrom" (ajuste del usuario).
 */

export interface SourceResult {
  source: SyncSource;
  status: "SUCCESS" | "ERROR" | "SKIPPED";
  created: number;
  updated: number;
  message: string;
}

/** Lo que ha cambiado, para avisar con una notificación de Windows. */
interface Changes {
  newTitles: string[];
  submittedTitles: string[];
}

const running = new Map<string, Promise<SourceResult[]>>();

/** Sincroniza un usuario. Si ya hay una sincronización suya en marcha, devuelve esa misma. */
export function runSync(userId: string, trigger: SyncTrigger = "manual", sources: SyncSource[] = ["ICAL", "MOODLE"]) {
  let p = running.get(userId);
  if (!p) {
    p = doSync(userId, trigger, sources).finally(() => running.delete(userId));
    running.set(userId, p);
  }
  return p;
}

async function doSync(userId: string, trigger: SyncTrigger, sources: SyncSource[]): Promise<SourceResult[]> {
  const changes: Changes = { newTitles: [], submittedTitles: [] };
  const results: SourceResult[] = [];
  if (sources.includes("ICAL")) results.push(await syncSource(userId, "ICAL", trigger, () => syncCalendar(userId, changes)));
  if (sources.includes("MOODLE")) results.push(await syncSource(userId, "MOODLE", trigger, () => syncMoodle(userId, changes)));
  notify(changes, trigger, (await getSettings(userId)).language);
  return results;
}

/** Notificación de Windows (solo en la app de escritorio y en las sincronizaciones automáticas o manuales). */
function notify({ newTitles, submittedTitles }: Changes, trigger: SyncTrigger, language: string) {
  const host = getHost();
  if (!host || trigger === "startup" && !newTitles.length && !submittedTitles.length) return;
  const lang = isLang(language) ? language : "es";
  const T = (text: string, n?: number) => translate(lang, text, { n: n ?? 0 });
  const list = (t: string[]) => t.slice(0, 3).join(" · ") + (t.length > 3 ? T(" y {n} más", t.length - 3) : "");
  if (newTitles.length) host.notify(newTitles.length === 1 ? T("Nueva entrega") : T("{n} entregas nuevas", newTitles.length), list(newTitles));
  if (submittedTitles.length) host.notify(submittedTitles.length === 1 ? T("Marcada como entregada") : T("{n} marcadas como entregadas", submittedTitles.length), list(submittedTitles));
}

async function syncSource(
  userId: string,
  source: SyncSource,
  trigger: SyncTrigger,
  fn: () => Promise<{ created: number; updated: number; message: string } | null>,
): Promise<SourceResult> {
  const log = await prisma.syncLog.create({ data: { userId, source, trigger } });
  try {
    const r = await fn();
    if (!r) {
      await prisma.syncLog.delete({ where: { id: log.id } });
      return { source, status: "SKIPPED", created: 0, updated: 0, message: "No configurado" };
    }
    await prisma.syncLog.update({
      where: { id: log.id },
      data: { status: "SUCCESS", created: r.created, updated: r.updated, message: r.message, finishedAt: new Date() },
    });
    return { source, status: "SUCCESS", ...r };
  } catch (err) {
    const message = (err as Error).message.slice(0, 500);
    await prisma.syncLog.update({ where: { id: log.id }, data: { status: "ERROR", message, finishedAt: new Date() } });
    return { source, status: "ERROR", created: 0, updated: 0, message };
  }
}

/* ---------------------------- fuentes ---------------------------- */

async function syncCalendar(userId: string, changes: Changes) {
  const { calendarUrl } = await getSettings(userId);
  if (!calendarUrl) return null;
  const items = await fetchCalendarTasks(calendarUrl);
  const { created, updated, skipped, older } = await upsertTasks(userId, items, "ICAL", changes);
  return { created, updated, message: `${items.length} eventos leídos · ${created} nuevos · ${skipped} de otros módulos · ${older} anteriores sin añadir` };
}

async function syncMoodle(userId: string, changes: Changes) {
  const cfg = await moodleConfigFor(userId);
  if (!cfg) return null;
  // Tareas aún abiertas: de ellas sale qué hay que preguntar a Moodle.
  const open = await prisma.task.findMany({
    where: { userId, status: { not: "SUBMITTED" } },
    select: { id: true, url: true, moodleId: true, icalUid: true },
  });
  const eventIdOf = (uid: string | null) => Number(uid?.match(/^(\d+)@/)?.[1] ?? NaN);
  const { tasks, via, links } = await fetchMoodleTasks(cfg, {
    knownAssignUrls: open.map((t) => t.url ?? "").filter((u) => u.includes("/mod/assign/")),
    quizIds: open.map((t) => Number(t.moodleId?.match(/^quiz-(\d+)$/)?.[1] ?? NaN)).filter(Number.isFinite),
    calendarEventIds: open.filter((t) => !t.moodleId).map((t) => eventIdOf(t.icalUid)).filter(Number.isFinite),
  });

  // Eventos del calendario sin emparejar → se les pone su actividad de Moodle.
  let linked = 0;
  for (const l of links) {
    const task = open.find((t) => !t.moodleId && eventIdOf(t.icalUid) === l.eventId);
    if (!task) continue;
    const taken = await prisma.task.findUnique({ where: { userId_moodleId: { userId, moodleId: l.moodleId } } });
    if (taken && taken.id !== task.id) continue;
    await prisma.task.update({ where: { id: task.id }, data: { moodleId: l.moodleId } });
    linked++;
  }

  const { created, updated, skipped, older } = await upsertTasks(userId, tasks, "MOODLE", changes);
  return {
    created,
    updated,
    message: `${tasks.length} actividades vía ${via} · ${created} nuevas · ${skipped} de otros módulos · ${older} anteriores sin añadir` +
      (linked ? ` · ${linked} del calendario enlazadas` : ""),
  };
}

/* ---------------------------- guardado ---------------------------- */

async function upsertTasks(userId: string, items: ExternalTask[], source: "ICAL" | "MOODLE", changes: Changes) {
  let created = 0;
  let updated = 0;
  let skipped = 0;
  let older = 0;
  const subjects = await prisma.subject.findMany({ where: { userId } });
  const { createFrom } = await getSettings(userId);

  for (const raw of items) {
    // Solo estado (p. ej. un cuestionario ya terminado): se marca la tarea que ya existe y nada más.
    if (raw.statusOnly && raw.moodleId) {
      const ex = await prisma.task.findUnique({ where: { userId_moodleId: { userId, moodleId: raw.moodleId } } });
      const change = ex ? nextStatus(ex, raw.submitted, raw) : {};
      if (ex && Object.keys(change).length) {
        await prisma.task.update({ where: { id: ex.id }, data: change });
        if (change.status === "SUBMITTED" && !ex.hidden) changes.submittedTitles.push(ex.title);
        updated++;
      }
      continue;
    }
    const item = { ...raw, title: decodeEntities(raw.title) };
    const subject = await resolveSubject(item, subjects);
    // Solo tus asignaturas: se ignoran cursos que no has añadido y asignaturas ocultas.
    if (!subject || !subject.active) {
      skipped++;
      continue;
    }
    const existing = await findExisting(userId, item, subject.id);

    if (existing) {
      const statusOnly = !item.icalUid && !item.moodleId;
      const keepTitle = statusOnly || (existing.source === "MOODLE" && source === "ICAL");
      const mine = existing.userEdited;
      const status = nextStatus(existing, item.submitted, item);
      const data: Partial<Task> = {
        title: keepTitle || mine ? existing.title : item.title,
        dueAt: mine ? existing.dueAt : item.dueAt ?? existing.dueAt,
        url: item.url ?? existing.url,
        description: item.description ?? existing.description,
        subjectId: mine ? existing.subjectId : item.courseName || item.courseId ? subject.id : existing.subjectId,
        icalUid: item.icalUid ?? existing.icalUid,
        moodleId: item.moodleId ?? existing.moodleId,
        ...status,
      };
      if (source === "MOODLE") data.source = "MOODLE";
      await prisma.task.update({ where: { id: existing.id }, data });
      if (status.status === "SUBMITTED" && !existing.hidden) changes.submittedTitles.push(existing.title);
      updated++;
    } else {
      if (!item.icalUid && !item.moodleId) continue;
      if (createFrom && (!item.dueAt || item.dueAt < createFrom)) {
        older++;
        continue;
      }
      await prisma.task.create({
        data: {
          userId,
          title: item.title,
          description: item.description ?? null,
          type: item.type,
          dueAt: item.dueAt,
          url: item.url ?? null,
          source,
          icalUid: item.icalUid,
          moodleId: item.moodleId,
          subjectId: subject.id,
          status: item.submitted ? "SUBMITTED" : "PENDING",
          completedAt: item.submitted ? submissionDate(item) : null,
        },
      });
      if (!item.submitted) changes.newTitles.push(`${subject.code}: ${item.title}`);
      created++;
    }
  }
  return { created, updated, skipped, older };
}

/** Fecha de entrega real; si Moodle no la da, la fecha límite (si ya pasó) o ahora. */
function submissionDate(item: ExternalTask): Date {
  if (item.submittedAt) return item.submittedAt;
  if (item.dueAt && item.dueAt.getTime() < Date.now()) return item.dueAt;
  return new Date();
}

function nextStatus(task: Task, submitted: boolean | undefined, item?: ExternalTask): Partial<Task> {
  if (submitted === true && task.status !== "SUBMITTED") {
    return { status: "SUBMITTED", completedAt: item ? submissionDate(item) : new Date(), manualStatus: false };
  }
  if (submitted === true && item?.submittedAt && task.completedAt?.getTime() !== item.submittedAt.getTime()) {
    return { completedAt: item.submittedAt };
  }
  if (submitted === false && task.status === "SUBMITTED" && !task.manualStatus) {
    return { status: "PENDING", completedAt: null };
  }
  return {};
}

async function findExisting(userId: string, item: ExternalTask, subjectId: string): Promise<Task | null> {
  if (item.moodleId) {
    const t = await prisma.task.findUnique({ where: { userId_moodleId: { userId, moodleId: item.moodleId } } });
    if (t) return t;
  }
  if (item.icalUid) {
    const t = await prisma.task.findUnique({ where: { userId_icalUid: { userId, icalUid: item.icalUid } } });
    if (t) return t;
  }
  if (item.url) {
    const t = await prisma.task.findFirst({ where: { userId, url: item.url } });
    if (t) return t;
  }
  // Gemela de la otra fuente: misma fecha (±10 min) y título parecido.
  if (item.dueAt) {
    const margin = 10 * 60_000;
    const candidates = await prisma.task.findMany({
      where: {
        userId,
        dueAt: { gte: new Date(item.dueAt.getTime() - margin), lte: new Date(item.dueAt.getTime() + margin) },
        OR: [{ subjectId }, { subjectId: null }],
      },
    });
    const a = normalize(item.title);
    return candidates.find((c) => {
      const b = normalize(c.title);
      return a === b || a.includes(b) || b.includes(a);
    }) ?? null;
  }
  return null;
}

async function resolveSubject(item: ExternalTask, subjects: Subject[]): Promise<Subject | null> {
  if (item.courseId) {
    const byId = subjects.find((s) => s.moodleCourseId === item.courseId);
    if (byId) return byId;
  }
  // Si sabemos el curso, se decide SOLO por el curso.
  const match = item.courseName ? matchSubject(item.courseName, subjects) : matchSubject(item.title, subjects);
  if (match && item.courseId && !match.moodleCourseId) {
    match.moodleCourseId = item.courseId;
    await prisma.subject.update({ where: { id: match.id }, data: { moodleCourseId: item.courseId } }).catch(() => undefined);
  }
  return match;
}

/* ---------------------------- automática ---------------------------- */

/**
 * Sincroniza a todos los usuarios que les toque según su frecuencia (lo llama el programador
 * cada 5 minutos) o a todos sin mirar la frecuencia (al arrancar o desde la bandeja).
 */
export async function syncDueUsers(trigger: "cron" | "startup" | "manual") {
  const users = await prisma.userSettings.findMany({ where: { setupDone: true } });
  for (const s of users) {
    if (trigger === "cron") {
      if (!s.syncEveryMin) continue;
      const last = await prisma.syncLog.findFirst({ where: { userId: s.userId }, orderBy: { startedAt: "desc" } });
      if (last && Date.now() - last.startedAt.getTime() < s.syncEveryMin * 60_000 - 30_000) continue;
    }
    try {
      await runSync(s.userId, trigger);
    } catch (e) {
      console.error("[sync]", s.userId, e);
    }
  }
}
