import "server-only";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { dataDir } from "./paths";

/**
 * Ajustes que son de ESTE PC (no se comparten en la nube):
 *  - la contraseña de Moodle, cifrada con la cuenta de Windows de este PC (otro PC no podría leerla);
 *  - la carpeta de la bóveda de Obsidian (la ruta cambia de un PC a otro).
 * Se guardan en device.json, dentro de la carpeta de datos de la app.
 */
export interface DeviceSettings {
  moodlePassEnc?: string | null;
  vaultPath?: string | null;
}

const file = () => path.join(dataDir(), "device.json");

function readAll(): Record<string, DeviceSettings> {
  try {
    return existsSync(file()) ? JSON.parse(readFileSync(file(), "utf8")) : {};
  } catch {
    return {};
  }
}

export function deviceGet(userId: string): DeviceSettings {
  return readAll()[userId] ?? {};
}

export function deviceSet(userId: string, patch: DeviceSettings) {
  const all = readAll();
  all[userId] = { ...all[userId], ...patch };
  writeFileSync(file(), JSON.stringify(all, null, 1), { mode: 0o600 });
}
