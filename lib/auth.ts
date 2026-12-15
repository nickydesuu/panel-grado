import "server-only";
import { createHash, randomBytes, scrypt as scryptCb, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { prisma } from "./db";
import { ensureDatabase } from "./migrate";

const scrypt = promisify(scryptCb) as (pw: string, salt: Buffer, keylen: number) => Promise<Buffer>;

export const SESSION_COOKIE = "panel_session";
/** Cookie NO secreta con el id del usuario: solo la usa el tema visual (colores de cada usuario). */
export const UID_COOKIE = "panel_uid";
const SESSION_DAYS = 30;

/* ------------------------------ contraseñas ------------------------------ */

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const hash = await scrypt(password, salt, 64);
  return `scrypt$${salt.toString("base64")}$${hash.toString("base64")}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [alg, salt, hash] = stored.split("$");
  if (alg !== "scrypt" || !salt || !hash) return false;
  const expected = Buffer.from(hash, "base64");
  const actual = await scrypt(password, Buffer.from(salt, "base64"), expected.length);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export function validateUsername(u: string): string | null {
  return /^[a-z0-9._-]{3,32}$/.test(u) ? null : "El usuario debe tener 3-32 caracteres: letras, números, punto, guion o guion bajo";
}
export function validatePassword(p: string): string | null {
  return p.length >= 6 ? null : "La contraseña debe tener al menos 6 caracteres";
}

/* ------------------------------ sesiones ------------------------------ */

const hashToken = (t: string) => createHash("sha256").update(t).digest("hex");

/** Inicia sesión: guarda la sesión (solo el hash del token) y pone la cookie. Usar en rutas de la API. */
export async function startSession(userId: string) {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 86_400_000);
  await prisma.session.create({ data: { id: hashToken(token), userId, expiresAt } });
  const store = await cookies();
  const opts = { path: "/", sameSite: "lax" as const, maxAge: SESSION_DAYS * 86_400 };
  store.set(SESSION_COOKIE, token, { ...opts, httpOnly: true });
  store.set(UID_COOKIE, userId, opts);
}

export async function endSession() {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (token) await prisma.session.deleteMany({ where: { id: hashToken(token) } });
  store.delete(SESSION_COOKIE);
  store.delete(UID_COOKIE);
}

/** Usuario con la sesión actual (o null). */
export async function currentUser() {
  await ensureDatabase();
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const session = await prisma.session.findUnique({ where: { id: hashToken(token) }, include: { user: true } });
  if (!session) return null;
  if (session.expiresAt < new Date()) {
    await prisma.session.delete({ where: { id: session.id } }).catch(() => null);
    return null;
  }
  return session.user;
}

export type CurrentUser = NonNullable<Awaited<ReturnType<typeof currentUser>>>;

/** Para rutas de la API: devuelve el usuario o una respuesta 401 lista para devolver. */
export async function requireUser(): Promise<{ user: CurrentUser; denied?: never } | { user?: never; denied: NextResponse }> {
  const user = await currentUser();
  if (!user) return { denied: NextResponse.json({ error: "Tienes que iniciar sesión" }, { status: 401 }) };
  return { user };
}
