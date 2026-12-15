import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { rejectIfNotFromPanel } from "@/lib/local";
import { ownsSubject, ownsTaskType } from "@/lib/owner";
import { parseTaskInput, type TaskInput } from "@/lib/taskInput";

/** Crear una tarea a mano (botón "Nueva tarea" del gestor). */
export async function POST(req: Request) {
  const bad = rejectIfNotFromPanel(req);
  if (bad) return bad;
  const { user, denied } = await requireUser();
  if (denied) return denied;
  const body = (await req.json()) as TaskInput;
  const parsed = parseTaskInput({ status: "PENDING", ...body, title: body.title ?? "" });
  if ("error" in parsed) return NextResponse.json(parsed, { status: 400 });
  if (!(await ownsSubject(user.id, parsed.data.subjectId as string | null))) {
    return NextResponse.json({ error: "Asignatura no válida" }, { status: 400 });
  }
  if (!(await ownsTaskType(user.id, parsed.data.type))) {
    return NextResponse.json({ error: "Tipo de tarea no válido" }, { status: 400 });
  }
  const task = await prisma.task.create({
    data: { ...(parsed.data as { title: string }), userId: user.id, source: "MANUAL" },
  });
  return NextResponse.json({ task });
}
