import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { rejectIfNotFromPanel } from "@/lib/local";

export const dynamic = "force-dynamic";

/** Tipos de tarea propios del usuario. */
export async function GET() {
  const { user, denied } = await requireUser();
  if (denied) return denied;
  const taskTypes = await prisma.taskType.findMany({ where: { userId: user.id }, orderBy: { name: "asc" }, select: { id: true, name: true } });
  return NextResponse.json({ taskTypes });
}

/** Crear un tipo: { name: "Prácticas" }. Si ya existe (sin mirar mayúsculas), devuelve ese. */
export async function POST(req: Request) {
  const bad = rejectIfNotFromPanel(req);
  if (bad) return bad;
  const { user, denied } = await requireUser();
  if (denied) return denied;
  const { name: raw } = (await req.json().catch(() => ({}))) as { name?: string };
  const name = String(raw ?? "").replace(/\s+/g, " ").trim().slice(0, 30);
  if (!name) return NextResponse.json({ error: "Escribe el nombre del tipo" }, { status: 400 });
  if (["tarea", "examen", "cuestionario", "evento"].includes(name.toLowerCase())) {
    return NextResponse.json({ error: `"${name}" ya existe como tipo de serie` }, { status: 400 });
  }
  const mine = await prisma.taskType.findMany({ where: { userId: user.id }, select: { id: true, name: true } });
  const same = mine.find((t) => t.name.toLowerCase() === name.toLowerCase());
  if (same) return NextResponse.json({ taskType: same });
  const taskType = await prisma.taskType.create({ data: { userId: user.id, name }, select: { id: true, name: true } });
  return NextResponse.json({ taskType });
}
