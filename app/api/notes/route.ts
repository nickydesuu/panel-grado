import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { rejectIfNotFromPanel } from "@/lib/local";
import { parseNoteInput, type NoteInput } from "@/lib/noteInput";
import { ownsSubject } from "@/lib/owner";

/** Crear una nota nueva (botón "Nueva nota" de Apuntes). */
export async function POST(req: Request) {
  const bad = rejectIfNotFromPanel(req);
  if (bad) return bad;
  const { user, denied } = await requireUser();
  if (denied) return denied;
  const parsed = parseNoteInput((await req.json().catch(() => ({}))) as NoteInput);
  if ("error" in parsed) return NextResponse.json(parsed, { status: 400 });
  if (!(await ownsSubject(user.id, parsed.data.subjectId as string | null))) {
    return NextResponse.json({ error: "Asignatura no válida" }, { status: 400 });
  }
  const note = await prisma.note.create({ data: { ...parsed.data, userId: user.id } });
  return NextResponse.json({ note });
}
