import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { rejectIfNotFromPanel } from "@/lib/local";
import { parseNoteInput, type NoteInput } from "@/lib/noteInput";
import { ownsSubject } from "@/lib/owner";
import { exportNote, trashNote } from "@/lib/vault";

/** Guardar cambios de una nota propia (el editor lo llama solo mientras escribes) y su copia en Obsidian. */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const bad = rejectIfNotFromPanel(req);
  if (bad) return bad;
  const { user, denied } = await requireUser();
  if (denied) return denied;
  const { id } = await params;
  const parsed = parseNoteInput((await req.json()) as NoteInput);
  if ("error" in parsed) return NextResponse.json(parsed, { status: 400 });
  if (!(await ownsSubject(user.id, parsed.data.subjectId as string | null))) {
    return NextResponse.json({ error: "Asignatura no válida" }, { status: 400 });
  }
  const own = await prisma.note.findFirst({ where: { id, userId: user.id }, select: { id: true } });
  if (!own) return NextResponse.json({ error: "La nota no existe" }, { status: 404 });
  const note = await prisma.note.update({ where: { id }, data: parsed.data });
  const vault = await exportNote(id);
  return NextResponse.json({ note, vault });
}

/** Borrar una nota propia. Su .md de Obsidian no se elimina: va a la papelera de la bóveda (.trash/). */
export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const bad = rejectIfNotFromPanel(req);
  if (bad) return bad;
  const { user, denied } = await requireUser();
  if (denied) return denied;
  const { id } = await params;
  const note = await prisma.note.findFirst({ where: { id, userId: user.id } });
  if (!note) return NextResponse.json({ ok: true });
  await prisma.note.delete({ where: { id } });
  const vault = await trashNote(user.id, id, note.vaultPath);
  return NextResponse.json({ ok: true, vault });
}
