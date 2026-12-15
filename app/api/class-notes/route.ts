import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { rejectIfNotFromPanel } from "@/lib/local";

export const dynamic = "force-dynamic";

/** Nota pequeña del apartado Clases: { text, date? (AAAA-MM-DD) }. */
export async function POST(req: Request) {
  const bad = rejectIfNotFromPanel(req);
  if (bad) return bad;
  const { user, denied } = await requireUser();
  if (denied) return denied;
  const body = (await req.json().catch(() => ({}))) as { text?: string; date?: string | null };
  const text = String(body.text ?? "").replace(/\s+/g, " ").trim().slice(0, 200);
  if (!text) return NextResponse.json({ error: "Escribe la nota" }, { status: 400 });
  const date = body.date && /^\d{4}-\d{2}-\d{2}$/.test(body.date) ? body.date : null;
  const note = await prisma.classNote.create({ data: { userId: user.id, text, date } });
  return NextResponse.json({ note: { id: note.id, text: note.text, date: note.date, createdAt: note.createdAt.toISOString() } });
}

/** Borrar una nota: ?id=… */
export async function DELETE(req: Request) {
  const bad = rejectIfNotFromPanel(req);
  if (bad) return bad;
  const { user, denied } = await requireUser();
  if (denied) return denied;
  const id = new URL(req.url).searchParams.get("id") ?? "";
  await prisma.classNote.deleteMany({ where: { id, userId: user.id } });
  return NextResponse.json({ ok: true });
}
