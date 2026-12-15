import "server-only";
import { avatarVersions } from "./userFiles";

/** URL de la foto de perfil (con versión para que el navegador no use una vieja) o null si no tiene. */
export async function avatarUrl(userId: string, username: string): Promise<string | null> {
  const v = (await avatarVersions([userId])).get(userId);
  return v ? `/api/avatar?u=${encodeURIComponent(username)}&v=${v}` : null;
}

export async function avatarUrls(users: { id: string; username: string }[]): Promise<Map<string, string>> {
  const versions = await avatarVersions(users.map((u) => u.id));
  return new Map(users.filter((u) => versions.has(u.id)).map((u) => [u.id, `/api/avatar?u=${encodeURIComponent(u.username)}&v=${versions.get(u.id)}`]));
}
