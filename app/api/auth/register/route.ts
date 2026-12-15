import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { hashPassword, startSession, validatePassword, validateUsername } from "@/lib/auth";
import { rejectIfNotFromPanel } from "@/lib/local";
import { ensureDatabase } from "@/lib/migrate";
import { todayStart } from "@/lib/settings";
import { cookies } from "next/headers";
import { LANG_COOKIE, isLang } from "@/lib/i18n";

/** Crear una cuenta nueva en esta app (y entrar con ella). */
export async function POST(req: Request) {
  const denied = rejectIfNotFromPanel(req);
  if (denied) return denied;
  await ensureDatabase();
  const body = (await req.json().catch(() => ({}))) as { username?: string; displayName?: string; course?: string; password?: string };
  const lang = (await cookies()).get(LANG_COOKIE)?.value;
  const username = (body.username ?? "").trim().toLowerCase();
  const displayName = (body.displayName ?? "").trim();
  const password = body.password ?? "";
  const err = validateUsername(username) ?? validatePassword(password) ?? (displayName ? null : "Pon tu nombre");
  if (err) return NextResponse.json({ error: err }, { status: 400 });
  if (await prisma.user.findUnique({ where: { username } })) {
    return NextResponse.json({ error: "Ese nombre de usuario ya existe" }, { status: 409 });
  }
  const user = await prisma.user.create({
    data: {
      username,
      displayName: displayName.slice(0, 60),
      course: (body.course ?? "").trim().slice(0, 80),
      passwordHash: await hashPassword(password),
      settings: { create: { createFrom: todayStart(), language: isLang(lang) ? lang : "es" } },
    },
  });
  await startSession(user.id);
  return NextResponse.json({ ok: true });
}
