import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { rejectIfNotFromPanel } from "@/lib/local";

export const dynamic = "force-dynamic";

/**
 * Borrar un tipo propio. Sus tareas no se borran: pasan a "Evento" (tipo de serie).
 * Los de serie (Tarea, Examen, Cuestionario, Evento) no están en esta tabla: no se pueden borrar.
 */
export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const bad = rejectIfNotFromPanel(req);
  if (bad) return bad;
  const { user, denied } = await requireUser();
  if (denied) return denied;
  const { id } = await params;
  const own = await prisma.taskType.findFirst({ where: { id, userId: user.id }, select: { id: true } });
  if (!own) return NextResponse.json({ error: "Ese tipo no existe" }, { status: 404 });
  const [moved] = await prisma.$transaction([
    prisma.task.updateMany({ where: { userId: user.id, type: `c:${id}` }, data: { type: "event" } }),
    prisma.taskType.delete({ where: { id } }),
  ]);
  return NextResponse.json({ ok: true, moved: moved.count });
}
