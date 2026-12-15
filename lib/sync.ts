import type { Subject, Task } from "@prisma/client";
import { prisma } from "./db";
import { getHost } from "./host";
import { fetchCalendarTasks } from "./ical";
import { fetchMoodleGrades, fetchMoodleNotifications, fetchMoodleTasks, type MoodleConfig } from "./moodle";
import { interpretGrade } from "./grades";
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
  newGrades: string[]; // "Asignatura: Actividad — B"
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
  const changes: Changes = { newTitles: [], submittedTitles: [], newGrades: [] };
  const results: SourceResult[] = [];
  if (sources.includes("ICAL")) results.push(await syncSource(userId, "ICAL", trigger, () => syncCalendar(userId, changes)));
  if (sources.includes("MOODLE")) results.push(await syncSource(userId, "MOODLE", trigger, () => syncMoodle(userId, changes)));
  await savePanelNotifications(userId, changes);
  notify(changes, trigger, (await getSettings(userId)).language);
  return results;
}

/** Notificación de Windows (solo en la app de escritorio y en las sincronizaciones automáticas o manuales). */
function notify({ newTitles, submittedTitles, newGrades }: Changes, trigger: SyncTrigger, language: string) {
  const host = getHost();
  if (!host || trigger === "startup" && !newTitles.length && !submittedTitles.length && !newGrades.length) return;
  const lang = isLang(language) ? language : "es";
  const T = (text: string, n?: number) => translate(lang, text, { n: n ?? 0 });
  const list = (t: string[]) => t.slice(0, 3).join(" · ") + (t.length > 3 ? T(" y {n} más", t.length - 3) : "");
  if (newTitles.length) host.notify(newTitles.length === 1 ? T("Nueva entrega") : T("{n} entregas nuevas", newTitles.length), list(newTitles));
  if (newGrades.length) host.notify(newGrades.length === 1 ? T("Nueva nota") : T("{n} notas nuevas", newGrades.length), list(newGrades));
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
  // Notas (solo con la API REST; en modo navegador no hay informe de calificaciones)
  let gradesMsg = "";
  if (via === "API REST") {
    try {
      const g = await syncGrades(userId, cfg, changes);
      gradesMsg = ` · ${g.graded} notas`;
    } catch (e) {
      gradesMsg = ` · notas: ${(e as Error).message.slice(0, 120)}`;
    }
    try {
      await syncMoodleNotifications(userId, cfg);
    } catch (e) {
      console.error("[sync] notificaciones", e);
    }
  }
  return {
    created,
    updated,
    message: `${tasks.length} actividades vía ${via} · ${created} nuevas · ${skipped} de otros módulos · ${older} anteriores sin añadir` +
      (linked ? ` · ${linked} del calendario enlazadas` : "") + gradesMsg,
  };
}

/* ---------------------------- notas ---------------------------- */

/**
 * Trae el informe de calificaciones de cada asignatura (todas las actividades, también las de
 * antes de la fecha de corte) y lo guarda en Grade. Avisa de las notas nuevas.
 */
async function syncGrades(userId: string, cfg: MoodleConfig, changes: Changes) {
  const subjects = await prisma.subject.findMany({ where: { userId, active: true, moodleCourseId: { not: null } } });
  if (!subjects.length) return { graded: 0 };
  const { courses: result, dueDates } = await fetchMoodleGrades(cfg, subjects.map((s) => s.moodleCourseId!));
  const old = new Map((await prisma.grade.findMany({ where: { userId } })).map((g) => [g.itemId, g]));
  const tasks = await prisma.task.findMany({ where: { userId, moodleId: { not: null } }, select: { moodleId: true, status: true, completedAt: true } });
  const pastSubmitted: { subjectId: string; name: string; module: string; moodleId: string; submittedAt: Date | null; gradedAt: Date | null; url: string | null }[] = [];
  const taskByMoodleId = new Map(tasks.map((t) => [t.moodleId!, t]));
  let graded = 0;

  for (const course of result) {
    const subject = subjects.find((s) => s.moodleCourseId === course.courseId)!;
    if (subject.gradesVisible !== course.visible) {
      await prisma.subject.update({ where: { id: subject.id }, data: { gradesVisible: course.visible } });
    }
    for (const it of course.items) {
      if (!it.itemmodule || !it.iteminstance) continue;
      const info = interpretGrade(it.gradeishidden ? null : it.gradeformatted, it.graderaw, it.grademax, it.grademin);
      const task = taskByMoodleId.get(`${it.itemmodule}-${it.iteminstance}`);
      const submittedAt = it.gradedatesubmitted ? new Date(it.gradedatesubmitted * 1000) : task?.status === "SUBMITTED" ? task.completedAt : null;
      const data = {
        subjectId: subject.id,
        courseId: course.courseId,
        module: it.itemmodule,
        instance: it.iteminstance,
        cmid: it.cmid ?? null,
        name: decodeEntities(it.itemname || "—"),
        grade: info.grade,
        raw: info.grade ? it.graderaw ?? null : null,
        max: it.grademax ?? null,
        min: it.grademin ?? null,
        outOf10: info.outOf10,
        passed: info.passed,
        submitted: Boolean(submittedAt) || info.grade !== null,
        submittedAt,
        gradedAt: info.grade && it.gradedategraded ? new Date(it.gradedategraded * 1000) : null,
        feedback: it.feedback ? it.feedback.replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").trim().slice(0, 2000) || null : null,
        url: it.cmid ? `${cfg.baseUrl}/mod/${it.itemmodule}/view.php?id=${it.cmid}` : null,
      };
      const prev = old.get(it.id);
      if (info.grade) graded++;
      if (!task && data.submitted && (it.itemmodule === "assign" || it.itemmodule === "quiz")) {
        pastSubmitted.push({ subjectId: subject.id, name: data.name, module: it.itemmodule, moodleId: `${it.itemmodule}-${it.iteminstance}`, submittedAt, gradedAt: data.gradedAt, url: data.url });
      }
      if (prev) {
        await prisma.grade.update({ where: { id: prev.id }, data });
        if (info.grade && prev.grade !== info.grade) changes.newGrades.push(`${subject.code}: ${data.name} — ${info.grade}`);
      } else {
        await prisma.grade.create({ data: { ...data, userId, itemId: it.id } });
        // La primera vez no se avisa de las notas que ya había (solo de las que lleguen después)
        if (info.grade && old.size) changes.newGrades.push(`${subject.code}: ${data.name} — ${info.grade}`);
      }
    }
  }
  await addPastSubmissions(userId, pastSubmitted, dueDates);
  return { graded };
}

/**
 * Entregas anteriores a la fecha de corte: se añaden como tareas ENTREGADAS para que salgan en
 * el dashboard (pestaña Entregadas, gráficas, calendario). No generan avisos.
 * Si ya hay una tarea igual (mismo título y asignatura, p. ej. del calendario) se enlaza con ella.
 */
async function addPastSubmissions(
  userId: string,
  items: { subjectId: string; name: string; module: string; moodleId: string; submittedAt: Date | null; gradedAt: Date | null; url: string | null }[],
  dueDates: Record<string, number>,
) {
  if (!items.length) return;
  const mine = await prisma.task.findMany({ where: { userId, moodleId: null }, select: { id: true, title: true, subjectId: true } });
  for (const it of items) {
    if (await prisma.task.findUnique({ where: { userId_moodleId: { userId, moodleId: it.moodleId } }, select: { id: true } })) continue;
    const twin = mine.find((t) => t.subjectId === it.subjectId && normalize(t.title) === normalize(it.name));
    if (twin) {
      await prisma.task.update({ where: { id: twin.id }, data: { moodleId: it.moodleId } });
      continue;
    }
    const due = dueDates[it.moodleId] ? new Date(dueDates[it.moodleId] * 1000) : it.submittedAt ?? it.gradedAt;
    await prisma.task.create({
      data: {
        userId,
        title: it.name,
        type: it.module === "quiz" ? "quiz" : /examen|exam|prova/i.test(it.name) ? "exam" : "assign",
        dueAt: due,
        url: it.url,
        source: "MOODLE",
        moodleId: it.moodleId,
        subjectId: it.subjectId,
        status: "SUBMITTED",
        completedAt: it.submittedAt ?? it.gradedAt ?? due ?? new Date(),
      },
    });
  }
}

/* ---------------------------- notificaciones ---------------------------- */

/** Tipo de aviso a partir del componente/evento de Moodle. */
function moodleKind(n: { component?: string; eventtype?: string; subject: string }): string {
  const e = `${n.component ?? ""}/${n.eventtype ?? ""}`.toLowerCase();
  if (/grad|feedback|qualific|calific|nota/.test(e + n.subject.toLowerCase())) return "grade";
  if (/due|overdue|venc/.test(e)) return "due";
  if (/quiz/.test(e)) return "quiz";
  if (/submission|lliur|entreg/.test(e)) return "submitted";
  return "other";
}

/** Guarda las notificaciones nuevas de la campana de Moodle (sin cambiar si ya las leíste aquí). */
async function syncMoodleNotifications(userId: string, cfg: MoodleConfig) {
  const list = await fetchMoodleNotifications(cfg);
  for (const n of list) {
    const exists = await prisma.notification.findUnique({ where: { userId_moodleId: { userId, moodleId: n.id } }, select: { id: true } });
    if (exists) continue;
    const body = (n.smallmessage || n.fullmessage || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    await prisma.notification.create({
      data: {
        userId, source: "MOODLE", moodleId: n.id, kind: moodleKind(n),
        title: decodeEntities(n.subject).slice(0, 300),
        body: body && body !== n.subject ? decodeEntities(body).slice(0, 1000) : null,
        url: n.contexturl || null,
        createdAt: new Date(n.timecreated * 1000),
      },
    });
  }
}

/** Avisos del propio panel: entregas nuevas, marcadas como entregadas y notas nuevas. */
async function savePanelNotifications(userId: string, c: Changes) {
  const rows = [
    ...c.newGrades.map((t) => ({ kind: "grade", title: t })),
    ...c.newTitles.map((t) => ({ kind: "new", title: t })),
    ...c.submittedTitles.map((t) => ({ kind: "submitted", title: t })),
  ];
  if (rows.length) await prisma.notification.createMany({ data: rows.map((r) => ({ ...r, userId, source: "PANEL" })) });
  // Solo se guardan las 300 últimas
  const old = await prisma.notification.findMany({ where: { userId }, orderBy: { createdAt: "desc" }, skip: 300, select: { id: true } });
  if (old.length) await prisma.notification.deleteMany({ where: { id: { in: old.map((o) => o.id) } } });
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
      // Antes de mirar Moodle, se baja lo de la nube (otro PC pudo traer ya las mismas tareas)
      const { syncCloudUser } = await import("./cloudSync");
      await syncCloudUser(s.userId, { full: true }).catch(() => undefined);
      await runSync(s.userId, trigger);
    } catch (e) {
      console.error("[sync]", s.userId, e);
    }
  }
}
