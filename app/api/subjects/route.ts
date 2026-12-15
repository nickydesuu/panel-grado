import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { rejectIfNotFromPanel } from "@/lib/local";
import { SUBJECT_COLORS, normalize, shortCourseName } from "@/lib/subjects";
import type { MoodleCourse } from "@/lib/types";

export const dynamic = "force-dynamic";

/** Asignaturas del usuario (para Ajustes y el asistente). */
export async function GET() {
  const { user, denied } = await requireUser();
  if (denied) return denied;
  const subjects = await prisma.subject.findMany({ where: { userId: user.id }, orderBy: { createdAt: "asc" } });
  return NextResponse.json({
    subjects: subjects.map((s) => ({
      id: s.id, code: s.code, name: s.name, color: s.color, active: s.active,
      moodleCourseId: s.moodleCourseId, vaultModule: s.vaultModule, total: 0, done: 0,
    })),
  });
}

/**
 * Crear asignaturas:
 *  - { code, name?, color? }            → una a mano
 *  - { courses: MoodleCourse[] }         → importar cursos de Moodle (los ya importados se saltan)
 */
export async function POST(req: Request) {
  const bad = rejectIfNotFromPanel(req);
  if (bad) return bad;
  const { user, denied } = await requireUser();
  if (denied) return denied;
  const body = (await req.json().catch(() => ({}))) as { code?: string; name?: string; color?: string; courses?: MoodleCourse[] };
  const existing = await prisma.subject.findMany({ where: { userId: user.id } });
  const nextColor = (i: number) => SUBJECT_COLORS[(existing.length + i) % SUBJECT_COLORS.length];
  const usedCodes = new Set(existing.map((s) => s.code.toLowerCase()));
  const uniqueCode = (c: string) => {
    let code = c.slice(0, 40);
    for (let n = 2; usedCodes.has(code.toLowerCase()); n++) code = `${c.slice(0, 36)} (${n})`;
    usedCodes.add(code.toLowerCase());
    return code;
  };

  if (Array.isArray(body.courses)) {
    let created = 0;
    for (const c of body.courses) {
      if (!Number.isInteger(c?.id) || existing.some((s) => s.moodleCourseId === c.id)) continue;
      await prisma.subject.create({
        data: {
          userId: user.id,
          code: uniqueCode(shortCourseName(String(c.fullname ?? c.shortname ?? "Curso"))),
          name: String(c.fullname ?? "").slice(0, 200) || String(c.shortname ?? "Curso"),
          color: nextColor(created),
          moodleCourseId: c.id,
          // Para reconocer el curso también en el calendario (CATEGORIES = nombre corto del curso)
          keywords: [c.fullname, c.shortname].filter(Boolean).map((k) => normalize(String(k))).join(","),
        },
      });
      created++;
    }
    return NextResponse.json({ created });
  }

  const code = (body.code ?? "").trim();
  if (!code) return NextResponse.json({ error: "Pon un nombre a la asignatura" }, { status: 400 });
  const name = (body.name ?? "").trim() || code;
  const color = /^#[0-9a-f]{6}$/i.test(body.color ?? "") ? body.color! : nextColor(0);
  const subject = await prisma.subject.create({
    data: { userId: user.id, code: uniqueCode(code), name: name.slice(0, 200), color, keywords: [code, name].map(normalize).join(",") },
  });
  return NextResponse.json({ subject });
}
