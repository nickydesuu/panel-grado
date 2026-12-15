import "server-only";
import type { CurrentUser } from "./auth";
import { prisma } from "./db";
import { publicSettings } from "./settings";
import type { DashboardData, TaskStatus } from "./types";
import { importVaultEdits } from "./vault";

/** Lee todo lo que necesita el panel del usuario con sesión y lo serializa para el cliente. */
export async function getDashboardData(user: CurrentUser): Promise<DashboardData> {
  const userId = user.id;
  await importVaultEdits(userId); // trae lo que hayas editado en Obsidian
  const [subjects, tasks, logs, notes, settings, taskTypes] = await Promise.all([
    prisma.subject.findMany({ where: { userId }, orderBy: [{ hoursPerWeek: "desc" }, { createdAt: "asc" }] }),
    prisma.task.findMany({
      where: { userId, hidden: false },
      include: { subject: { select: { id: true, code: true, color: true } } },
      orderBy: [{ dueAt: "asc" }],
    }),
    prisma.syncLog.findMany({ where: { userId }, orderBy: { startedAt: "desc" }, take: 20 }),
    prisma.note.findMany({ where: { userId }, orderBy: [{ pinned: "desc" }, { updatedAt: "desc" }] }),
    publicSettings(userId),
    prisma.taskType.findMany({ where: { userId }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
  ]);

  const lastSync = ["ICAL", "MOODLE"]
    .map((src) => logs.find((l) => l.source === src))
    .filter((l): l is NonNullable<typeof l> => Boolean(l))
    .map((l) => ({
      source: l.source,
      status: l.status,
      trigger: l.trigger,
      created: l.created,
      updated: l.updated,
      message: l.message,
      startedAt: l.startedAt.toISOString(),
      finishedAt: l.finishedAt?.toISOString() ?? null,
    }));

  return {
    now: new Date().toISOString(),
    taskTypes,
    user: { id: user.id, username: user.username, displayName: user.displayName, course: user.course },
    subjects: subjects.map((s) => ({
      id: s.id,
      code: s.code,
      name: s.name,
      color: s.color,
      active: s.active,
      moodleCourseId: s.moodleCourseId,
      vaultModule: s.vaultModule,
      total: tasks.filter((t) => t.subjectId === s.id).length,
      done: tasks.filter((t) => t.subjectId === s.id && t.status === "SUBMITTED").length,
    })),
    tasks: tasks.map((t) => ({
      id: t.id,
      title: t.title,
      type: t.type,
      status: t.status as TaskStatus,
      progress: t.progress,
      attachment: t.attachment,
      dueAt: t.dueAt?.toISOString() ?? null,
      url: t.url,
      source: t.source,
      completedAt: t.completedAt?.toISOString() ?? null,
      subject: t.subject,
    })),
    notes: notes.map((n) => ({
      id: n.id, title: n.title, content: n.content, pinned: n.pinned, subjectId: n.subjectId, vaultPath: n.vaultPath,
      createdAt: n.createdAt.toISOString(), updatedAt: n.updatedAt.toISOString(),
    })),
    lastSync,
    settings,
    config: {
      moodleUrl: settings.moodleUrl || null,
      hasCalendar: Boolean(settings.calendarUrl),
      hasMoodleCreds: Boolean(settings.moodleUrl && settings.moodleUser && settings.hasMoodlePass),
      autoSync: settings.syncEveryMin > 0,
      syncEveryMin: settings.syncEveryMin,
      createFrom: settings.createFrom,
      vault: Boolean(settings.vaultPath),
    },
  };
}
