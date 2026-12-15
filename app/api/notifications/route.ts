import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { rejectIfNotFromPanel } from "@/lib/local";

export const dynamic = "force-dynamic";

/** Marcar como leídas: { ids: [...] } o { all: true }. Solo en el panel (en Moodle no se toca). */
export async function PATCH(req: Request) {
  const bad = rejectIfNotFromPanel(req);
  if (bad) return bad;
  const { user, denied } = await requireUser();
  if (denied) return denied;
  const body = (await req.json().catch(() => ({}))) as { ids?: string[]; all?: boolean; read?: boolean };
  const read = body.read !== false;
  const where = body.all ? { userId: user.id } : { userId: user.id, id: { in: (body.ids ?? []).filter((x) => typeof x === "string").slice(0, 500) } };
  const r = await prisma.notification.updateMany({ where, data: { read } });
  return NextResponse.json({ ok: true, count: r.count });
}

/** Borrar todas las notificaciones ya leídas. */
export async function DELETE(req: Request) {
  const bad = rejectIfNotFromPanel(req);
  if (bad) return bad;
  const { user, denied } = await requireUser();
  if (denied) return denied;
  const r = await prisma.notification.deleteMany({ where: { userId: user.id, read: true } });
  return NextResponse.json({ ok: true, count: r.count });
}
