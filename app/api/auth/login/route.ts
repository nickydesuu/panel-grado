import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { hashPassword, startSession, verifyPassword } from "@/lib/auth";
import { CloudError, cloudSignIn, localUserFromCloud, normEmail } from "@/lib/cloudAuth";
import { cloudConfigured } from "@/lib/cloudConfig";
import { saveSession, syncCloudUser } from "@/lib/cloudSync";
import { rejectIfNotFromPanel } from "@/lib/local";
import { ensureDatabase } from "@/lib/migrate";
import { getSettings, rememberLanguage } from "@/lib/settings";

// Freno sencillo contra probar contraseñas a lo loco: 5 intentos fallidos por usuario → espera 1 min.
const fails = new Map<string, { n: number; until: number }>();

/**
 * Entrar.
 *  - { username, password }: una cuenta de la lista de este PC. Si está en la nube y hay internet, la
 *    contraseña se comprueba en la nube (pudo cambiarse en otro PC); sin internet, con la de aquí.
 *  - { email, password }: una cuenta de la nube que aún no está en este PC (se baja con sus datos).
 */
export async function POST(req: Request) {
  const denied = rejectIfNotFromPanel(req);
  if (denied) return denied;
  await ensureDatabase();
  const body = (await req.json().catch(() => ({}))) as { username?: string; email?: string; password?: string };
  const password = body.password ?? "";
  const key = (body.email ?? body.username ?? "").trim().toLowerCase();
  const f = fails.get(key);
  if (f && f.until > Date.now()) return NextResponse.json({ error: "Demasiados intentos. Espera un minuto." }, { status: 429 });
  const fail = (msg = "Usuario o contraseña incorrectos", status = 401) => {
    const n = (f?.n ?? 0) + 1;
    fails.set(key, { n, until: n >= 5 ? Date.now() + 60_000 : 0 });
    return NextResponse.json({ error: msg }, { status });
  };

  try {
    let user = body.email
      ? await prisma.user.findUnique({ where: { email: normEmail(body.email) } })
      : await prisma.user.findUnique({ where: { username: key } });

    if (!user && body.email) {
      // Cuenta de la nube nueva en este PC
      if (!cloudConfigured()) return fail("La sincronización no está disponible en esta versión", 400);
      const session = await cloudSignIn(body.email, password);
      user = await localUserFromCloud(session, password);
    } else if (!user) {
      return fail();
    } else if (user.cloudId && user.email && cloudConfigured()) {
      try {
        const session = await cloudSignIn(user.email, password);
        if (session.user.id !== user.cloudId) return fail("Esa cuenta no coincide con la de este PC");
        saveSession(user.id, session);
        if (!(await verifyPassword(password, user.passwordHash))) {
          await prisma.user.update({ where: { id: user.id }, data: { passwordHash: await hashPassword(password), updatedAt: user.updatedAt } });
        }
        void syncCloudUser(user.id, { full: true }).catch(() => undefined);
      } catch (e) {
        // Sin internet: se entra con la contraseña guardada en este PC
        if (!(e instanceof CloudError && e.status === 503)) return fail(e instanceof CloudError ? e.message : undefined);
        if (!(await verifyPassword(password, user.passwordHash))) return fail();
      }
    } else if (!(await verifyPassword(password, user.passwordHash))) {
      return fail();
    }

    fails.delete(key);
    await startSession(user.id);
    await rememberLanguage((await getSettings(user.id)).language); // cada cuenta, su idioma
    return NextResponse.json({ ok: true });
  } catch (e) {
    if (e instanceof CloudError) return e.status === 401 ? fail(e.message) : NextResponse.json({ error: e.message }, { status: e.status });
    throw e;
  }
}
