import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { prisma } from "@/lib/db";
import { hashPassword, startSession, validatePassword, validateUsername } from "@/lib/auth";
import { CloudError, cloudSignUp, normEmail, validEmail } from "@/lib/cloudAuth";
import { cloudConfigured } from "@/lib/cloudConfig";
import { saveSession, syncCloudUser } from "@/lib/cloudSync";
import { deviceSet } from "@/lib/device";
import { LANG_COOKIE, isLang } from "@/lib/i18n";
import { rejectIfNotFromPanel } from "@/lib/local";
import { ensureDatabase } from "@/lib/migrate";
import { rememberLanguage, todayStart } from "@/lib/settings";

/**
 * Crear una cuenta nueva (y entrar con ella).
 *  - Con correo: cuenta en la nube (se sincroniza sola entre PC). Hace falta internet.
 *  - localOnly: cuenta solo de este PC, con nombre de usuario (se puede enlazar a la nube después).
 */
export async function POST(req: Request) {
  const denied = rejectIfNotFromPanel(req);
  if (denied) return denied;
  await ensureDatabase();
  const body = (await req.json().catch(() => ({}))) as {
    username?: string; email?: string; displayName?: string; course?: string; password?: string; localOnly?: boolean;
  };
  const lang = (await cookies()).get(LANG_COOKIE)?.value;
  const language = isLang(lang) ? lang : "es";
  const displayName = (body.displayName ?? "").trim().slice(0, 60);
  const course = (body.course ?? "").trim().slice(0, 80);
  const password = body.password ?? "";
  const pwErr = validatePassword(password) ?? (displayName ? null : "Pon tu nombre");
  if (pwErr) return NextResponse.json({ error: pwErr }, { status: 400 });

  // Cuenta solo de este PC
  if (body.localOnly || !cloudConfigured()) {
    const username = (body.username ?? "").trim().toLowerCase();
    const err = validateUsername(username);
    if (err) return NextResponse.json({ error: err }, { status: 400 });
    if (await prisma.user.findUnique({ where: { username } })) {
      return NextResponse.json({ error: "Ese nombre de usuario ya existe" }, { status: 409 });
    }
    const user = await prisma.user.create({
      data: { username, displayName, course, passwordHash: await hashPassword(password), settings: { create: { createFrom: todayStart(), syncEveryMin: 5, language } } },
    });
    await startSession(user.id);
    return NextResponse.json({ ok: true });
  }

  // Cuenta en la nube
  const email = normEmail(body.email ?? "");
  if (!validEmail(email)) return NextResponse.json({ error: "El correo no es válido" }, { status: 400 });
  if (await prisma.user.findUnique({ where: { email } })) {
    return NextResponse.json({ error: "Esa cuenta ya está en este PC: entra con ella" }, { status: 409 });
  }
  try {
    const session = await cloudSignUp(email, password, displayName);
    const base = (email.split("@")[0].replace(/[^a-z0-9._-]/g, "") || "usuario").slice(0, 28).padEnd(3, "0");
    let username = base;
    for (let n = 2; await prisma.user.findUnique({ where: { username }, select: { id: true } }); n++) username = `${base}${n}`;
    const user = await prisma.user.create({
      data: {
        username, email, cloudId: session.user.id, displayName, course, passwordHash: await hashPassword(password),
        settings: { create: { createFrom: todayStart(), syncEveryMin: 5, language } },
      },
    });
    deviceSet(user.id, { cloud: { cursors: {}, lastPushAt: 0 } });
    saveSession(user.id, session);
    await startSession(user.id);
    await rememberLanguage(language);
    await syncCloudUser(user.id, { full: true }).catch(() => undefined);
    return NextResponse.json({ ok: true });
  } catch (e) {
    if (e instanceof CloudError) return NextResponse.json({ error: e.message }, { status: e.status });
    throw e;
  }
}
