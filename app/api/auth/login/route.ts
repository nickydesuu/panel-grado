import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { startSession, verifyPassword } from "@/lib/auth";
import { rejectIfNotFromPanel } from "@/lib/local";
import { ensureDatabase } from "@/lib/migrate";
import { getSettings, rememberLanguage } from "@/lib/settings";

// Freno sencillo contra probar contraseñas a lo loco: 5 intentos fallidos por usuario → espera 1 min.
const fails = new Map<string, { n: number; until: number }>();

export async function POST(req: Request) {
  const denied = rejectIfNotFromPanel(req);
  if (denied) return denied;
  await ensureDatabase();
  const { username = "", password = "" } = (await req.json().catch(() => ({}))) as { username?: string; password?: string };
  const key = username.trim().toLowerCase();
  const f = fails.get(key);
  if (f && f.until > Date.now()) {
    return NextResponse.json({ error: "Demasiados intentos. Espera un minuto." }, { status: 429 });
  }
  const user = await prisma.user.findUnique({ where: { username: key } });
  if (!user || !(await verifyPassword(password, user.passwordHash))) {
    const n = (f?.n ?? 0) + 1;
    fails.set(key, { n, until: n >= 5 ? Date.now() + 60_000 : 0 });
    return NextResponse.json({ error: "Usuario o contraseña incorrectos" }, { status: 401 });
  }
  fails.delete(key);
  await startSession(user.id);
  await rememberLanguage((await getSettings(user.id)).language); // cada cuenta, su idioma
  return NextResponse.json({ ok: true });
}
