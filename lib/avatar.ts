import "server-only";
import { statSync } from "node:fs";
import path from "node:path";
import { userDir } from "./paths";

/** Foto de perfil de cada usuario: users/<id>/avatar (+ avatar.type con el tipo de imagen). */
export function avatarFiles(userId: string) {
  const dir = userDir(userId);
  return { file: path.join(dir, "avatar"), type: path.join(dir, "avatar.type") };
}

/** URL de la foto (con versión para que el navegador no use una vieja) o null si no tiene. */
export function avatarUrl(userId: string, username: string): string | null {
  try {
    const v = Math.round(statSync(avatarFiles(userId).file).mtimeMs);
    return `/api/avatar?u=${encodeURIComponent(username)}&v=${v}`;
  } catch {
    return null;
  }
}
