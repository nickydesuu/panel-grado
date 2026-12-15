import "server-only";
import { prisma } from "./db";

/** ¿La asignatura es de este usuario? (para no poder asignar tareas o notas a asignaturas de otro). */
export async function ownsSubject(userId: string, subjectId: string | null | undefined): Promise<boolean> {
  if (!subjectId) return true;
  return Boolean(await prisma.subject.findFirst({ where: { id: subjectId, userId }, select: { id: true } }));
}

/** ¿El tipo de tarea es válido para este usuario? Los de serie siempre; los propios ("c:<id>") solo si son suyos. */
export async function ownsTaskType(userId: string, type: unknown): Promise<boolean> {
  if (typeof type !== "string" || !type.startsWith("c:")) return true;
  return Boolean(await prisma.taskType.findFirst({ where: { id: type.slice(2), userId }, select: { id: true } }));
}
