import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { rejectIfNotFromPanel } from "@/lib/local";
import { getSettings } from "@/lib/settings";
import { cleanTimetable } from "@/lib/timetable";

export const dynamic = "force-dynamic";

/** Guardar el horario de clases del usuario (el JSON entero). { timetable: null } lo borra. */
export async function PUT(req: Request) {
  const bad = rejectIfNotFromPanel(req);
  if (bad) return bad;
  const { user, denied } = await requireUser();
  if (denied) return denied;
  const raw = await req.text();
  if (raw.length > 100_000) return NextResponse.json({ error: "El horario es demasiado grande" }, { status: 413 });
  const body = JSON.parse(raw || "{}") as { timetable?: unknown };
  const t = body.timetable === null ? null : cleanTimetable(body.timetable);
  if (body.timetable !== null && !t) return NextResponse.json({ error: "Horario no válido" }, { status: 400 });
  await getSettings(user.id);
  await prisma.userSettings.update({ where: { userId: user.id }, data: { timetable: t ? JSON.stringify(t) : null } });
  return NextResponse.json({ timetable: t });
}
