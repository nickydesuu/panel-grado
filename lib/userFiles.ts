import "server-only";
import { readFile, rm } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { prisma } from "./db";
import { userDir } from "./paths";

/**
 * Foto de perfil y fondo de cada usuario, en la base de datos (así se ven en todos los PC si usas la nube).
 * Versiones anteriores las guardaban como archivos en users/<id>/: se pasan a la base de datos la primera vez.
 */
export type FileKind = "avatar" | "background";

async function importOldFile(userId: string, kind: FileKind) {
  const dir = userDir(userId);
  const file = path.join(dir, kind), typeFile = path.join(dir, `${kind}.type`);
  if (!existsSync(file) || !existsSync(typeFile)) return null;
  const [data, type] = await Promise.all([readFile(file), readFile(typeFile, "utf8")]);
  const row = await prisma.userFile.upsert({
    where: { userId_kind: { userId, kind } },
    create: { userId, kind, type, data },
    update: {},
  });
  await Promise.all([rm(file, { force: true }), rm(typeFile, { force: true })]);
  return row;
}

export async function getUserFile(userId: string, kind: FileKind) {
  return (await prisma.userFile.findUnique({ where: { userId_kind: { userId, kind } } })) ?? (await importOldFile(userId, kind));
}

export async function saveUserFile(userId: string, kind: FileKind, type: string, data: Buffer) {
  const bytes = new Uint8Array(data);
  await prisma.userFile.upsert({
    where: { userId_kind: { userId, kind } },
    create: { userId, kind, type, data: bytes },
    update: { type, data: bytes },
  });
}

export async function deleteUserFile(userId: string, kind: FileKind) {
  await prisma.userFile.deleteMany({ where: { userId, kind } });
  const dir = userDir(userId);
  await Promise.all([rm(path.join(dir, kind), { force: true }), rm(path.join(dir, `${kind}.type`), { force: true })]);
}

/** Fecha de la foto de perfil de cada usuario (para la URL con versión), sin leer las imágenes. */
export async function avatarVersions(userIds: string[]): Promise<Map<string, number>> {
  const rows = await prisma.userFile.findMany({ where: { kind: "avatar", userId: { in: userIds } }, select: { userId: true, updatedAt: true } });
  const m = new Map(rows.map((r) => [r.userId, r.updatedAt.getTime()]));
  for (const id of userIds) if (!m.has(id) && existsSync(path.join(userDir(id), "avatar"))) m.set(id, 1);
  return m;
}
