import "server-only";
import { prisma } from "./db";

/** ¿La asignatura es de este usuario? (para no poder asignar tareas o notas a asignaturas de otro). */
export async function ownsSubject(userId: string, subjectId: string | null | undefined): Promise<boolean> {
  if (!subjectId) return true;
  return Boolean(await prisma.subject.findFirst({ where: { id: subjectId, userId }, select: { id: true } }));
}
