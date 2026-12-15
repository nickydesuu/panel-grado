import "server-only";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { getHost } from "./host";
import { dataDir } from "./paths";

/**
 * Cifrado de secretos (la contraseña de Moodle de cada usuario).
 * - En la app instalada: cifrado del propio Windows (DPAPI, vía Electron safeStorage),
 *   ligado a tu cuenta de Windows. Se guarda como "os:<base64>".
 * - Si no está disponible (desarrollo): AES-256-GCM con una clave aleatoria guardada en la
 *   carpeta de datos. Se guarda como "aes:<iv>.<tag>.<datos>".
 * Nunca se guarda la contraseña en claro.
 */

function localKey(): Buffer {
  const file = path.join(dataDir(), "secret.key");
  if (!existsSync(file)) writeFileSync(file, randomBytes(32).toString("base64"), { mode: 0o600 });
  return Buffer.from(readFileSync(file, "utf8").trim(), "base64");
}

export function encryptSecret(plain: string): string {
  const host = getHost();
  const os = host?.encrypt(plain);
  if (os) return `os:${os}`;
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", localKey(), iv);
  const data = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return `aes:${iv.toString("base64")}.${c.getAuthTag().toString("base64")}.${data.toString("base64")}`;
}

export function decryptSecret(stored: string | null | undefined): string | null {
  if (!stored) return null;
  try {
    if (stored.startsWith("os:")) return getHost()?.decrypt(stored.slice(3)) ?? null;
    if (stored.startsWith("aes:")) {
      const [iv, tag, data] = stored.slice(4).split(".").map((s) => Buffer.from(s, "base64"));
      const d = createDecipheriv("aes-256-gcm", localKey(), iv);
      d.setAuthTag(tag);
      return Buffer.concat([d.update(data), d.final()]).toString("utf8");
    }
  } catch {
    /* clave cambiada o dato dañado */
  }
  return null;
}
