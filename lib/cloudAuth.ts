import "server-only";
import type { Session } from "@supabase/supabase-js";
import { hashPassword } from "./auth";
import { prisma } from "./db";
import { deviceSet } from "./device";
import { anonClient, isNetwork, saveSession, sessionFor, syncCloudUser } from "./cloudSync";
import { todayStart } from "./settings";

/**
 * Cuentas en la nube (Supabase Auth, con correo y contraseña).
 * La cuenta local de cada PC queda enlazada a la de la nube (User.cloudId) y guarda el hash de la
 * contraseña, así se puede entrar también sin internet.
 */

export class CloudError extends Error {
  constructor(message: string, public status = 400) { super(message); }
}

export const normEmail = (e: string) => e.trim().toLowerCase();
export const validEmail = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);

function authMessage(e: { message?: string; status?: number; code?: string } | null | undefined): string {
  const m = `${e?.code ?? ""} ${e?.message ?? ""}`;
  if (isNetwork(e)) return "Sin conexión con la nube (¿hay internet?)";
  if (/invalid.*credentials|invalid_credentials/i.test(m)) return "Correo o contraseña incorrectos";
  if (/already.*registered|user_already_exists|email_exists/i.test(m)) return "Ya existe una cuenta con ese correo: entra con ella";
  if (/email.*not.*confirmed|email_not_confirmed/i.test(m)) return "Ese correo aún no está confirmado";
  if (/password.*(short|weak|at least)|weak_password/i.test(m)) return "La contraseña debe tener al menos 6 caracteres";
  if (/rate|too many/i.test(m)) return "Demasiados intentos. Espera un minuto.";
  if (/invalid.*email|email_address_invalid/i.test(m)) return "El correo no es válido";
  return (e?.message ?? "Error de la nube").slice(0, 200);
}

/** Crea la cuenta en la nube. Devuelve su sesión. */
export async function cloudSignUp(email: string, password: string, displayName: string): Promise<Session> {
  const { data, error } = await anonClient().auth.signUp({ email: normEmail(email), password, options: { data: { displayName } } });
  if (error) throw new CloudError(authMessage(error), isNetwork(error) ? 503 : 400);
  if (!data.session) throw new CloudError("Supabase pide confirmar el correo: desactiva «Confirm email» en Authentication → Providers → Email", 400);
  return data.session;
}

export async function cloudSignIn(email: string, password: string): Promise<Session> {
  const { data, error } = await anonClient().auth.signInWithPassword({ email: normEmail(email), password });
  if (error || !data.session) throw new CloudError(authMessage(error), error && isNetwork(error) ? 503 : 401);
  return data.session;
}

/** Nombre de usuario local (para la lista de cuentas de este PC) a partir del correo. */
async function freeUsername(email: string): Promise<string> {
  const base = (normEmail(email).split("@")[0].replace(/[^a-z0-9._-]/g, "") || "usuario").slice(0, 28).padEnd(3, "0");
  for (let n = 1; ; n++) {
    const u = n === 1 ? base : `${base}${n}`;
    if (!(await prisma.user.findUnique({ where: { username: u }, select: { id: true } }))) return u;
  }
}

/** Primera vez que alguien entra en este PC con su cuenta de la nube: se crea la cuenta local y se bajan sus datos. */
export async function localUserFromCloud(session: Session, password: string) {
  const cloudId = session.user.id;
  const email = normEmail(session.user.email ?? "");
  let user = await prisma.user.findUnique({ where: { cloudId } });
  if (!user) {
    const meta = session.user.user_metadata as { displayName?: string } | undefined;
    user = await prisma.user.create({
      data: {
        username: await freeUsername(email),
        email,
        cloudId,
        displayName: (meta?.displayName || email.split("@")[0]).slice(0, 60),
        passwordHash: await hashPassword(password),
        // Fecha antigua: lo que haya en la nube (perfil y ajustes) gana al bajar
        updatedAt: new Date(0),
        settings: { create: { createFrom: todayStart(), updatedAt: new Date(0) } },
      },
    });
    deviceSet(user.id, { cloud: { cursors: {}, lastPushAt: Date.now() } });
  } else {
    user = await prisma.user.update({ where: { id: user.id }, data: { passwordHash: await hashPassword(password), email } });
  }
  saveSession(user.id, session);
  await syncCloudUser(user.id, { full: true }).catch(() => undefined);
  return user;
}

/**
 * Enlaza una cuenta que solo estaba en este PC con la nube (creando la cuenta de la nube o entrando
 * en una que ya exista) y sube todos sus datos.
 */
export async function linkLocalUser(userId: string, email: string, password: string, create: boolean) {
  const session = create ? await cloudSignUp(email, password, (await prisma.user.findUniqueOrThrow({ where: { id: userId } })).displayName) : await cloudSignIn(email, password);
  const taken = await prisma.user.findUnique({ where: { cloudId: session.user.id }, select: { id: true } });
  if (taken && taken.id !== userId) throw new CloudError("Esa cuenta de la nube ya está enlazada con otra cuenta de este PC");
  await prisma.user.update({ where: { id: userId }, data: { email: normEmail(email), cloudId: session.user.id, passwordHash: await hashPassword(password) } });
  // Todo lo de este PC se sube y se baja lo que ya hubiera en la nube. -1 (y no 0): las filas creadas
  // antes de la versión 1.6.0 tienen updatedAt = 0 (la migración no sabía su fecha) y también deben subir.
  deviceSet(userId, { cloud: { cursors: {}, lastPushAt: -1 } });
  saveSession(userId, session);
  await syncCloudUser(userId, { full: true });
}

/** Cambiar la contraseña también en la nube (hace falta internet). */
export async function cloudChangePassword(userId: string, newPassword: string) {
  const session = await sessionFor(userId).catch((e) => {
    throw new CloudError(isNetwork(e) ? "Necesitas internet para cambiar la contraseña de una cuenta de la nube" : (e as Error).message, 503);
  });
  const client = anonClient();
  await client.auth.setSession({ access_token: session.access_token, refresh_token: session.refresh_token });
  const { data, error } = await client.auth.updateUser({ password: newPassword });
  if (error) throw new CloudError(authMessage(error));
  const s = (await client.auth.getSession()).data.session;
  if (s) saveSession(userId, s);
  return data.user;
}
