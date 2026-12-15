import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { rejectIfNotFromPanel } from "@/lib/local";
import { ownsSubject, ownsTaskType } from "@/lib/owner";
import { parseTaskInput, type TaskInput } from "@/lib/taskInput";

const notFound = () => NextResponse.json({ error: "La tarea no existe" }, { status: 404 });

/** Editar una tarea propia: estado, progreso, título, fecha, asignatura, tipo, documento o enlace. */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const bad = rejectIfNotFromPanel(req);
  if (bad) return bad;
  const { user, denied } = await requireUser();
  if (denied) return denied;
  const { id } = await params;
  const parsed = parseTaskInput((await req.json()) as TaskInput);
  if ("error" in parsed) return NextResponse.json(parsed, { status: 400 });
  if (!(await ownsSubject(user.id, parsed.data.subjectId as string | null))) {
    return NextResponse.json({ error: "Asignatura no válida" }, { status: 400 });
  }
  if (!(await ownsTaskType(user.id, parsed.data.type))) {
    return NextResponse.json({ error: "Tipo de tarea no válido" }, { status: 400 });
  }
  const own = await prisma.task.findFirst({ where: { id, userId: user.id }, select: { id: true } });
  if (!own) return notFound();
  const task = await prisma.task.update({ where: { id }, data: parsed.data });
  return NextResponse.json({ task });
}

/**
 * Borrar una tarea propia. Las creadas a mano se borran; las de Moodle/calendario se ocultan
 * (hidden) para que la sincronización no las vuelva a crear.
 */
export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const bad = rejectIfNotFromPanel(req);
  if (bad) return bad;
  const { user, denied } = await requireUser();
  if (denied) return denied;
  const { id } = await params;
  const task = await prisma.task.findFirst({ where: { id, userId: user.id } });
  if (!task) return notFound();
  if (task.source === "MANUAL") await prisma.task.delete({ where: { id } });
  else await prisma.task.update({ where: { id }, data: { hidden: true } });
  return NextResponse.json({ ok: true });
}
