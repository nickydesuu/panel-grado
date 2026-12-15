import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { openFile } from "@/lib/desktop";
import { rejectIfNotFromPanel } from "@/lib/local";

/** Abre el documento de una tarea propia con su programa (Word, etc.). Solo la ruta guardada en la BD. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const bad = rejectIfNotFromPanel(req);
  if (bad) return bad;
  const { user, denied } = await requireUser();
  if (denied) return denied;
  const { id } = await params;
  const task = await prisma.task.findFirst({ where: { id, userId: user.id }, select: { attachment: true } });
  if (!task?.attachment) return NextResponse.json({ error: "La tarea no tiene documento" }, { status: 404 });
  try {
    await openFile(task.attachment);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 404 });
  }
}
