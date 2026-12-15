/**
 * Next.js ejecuta register() una vez al arrancar el servidor (dentro de la app, al abrirla).
 *  1) Crea o actualiza la base de datos (migraciones).
 *  2) Programa la sincronización automática: cada 5 minutos se mira a qué usuarios les toca
 *     según la frecuencia que eligió cada uno en Ajustes.
 *  3) Sincroniza una vez al arrancar (por si el PC ha estado apagado).
 *  4) Deja a Electron la función "sincronizar ahora" (menú de la bandeja).
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;

  const g = globalThis as unknown as { __panelScheduler?: boolean };
  if (g.__panelScheduler) return; // evita duplicarlo con las recargas en desarrollo
  g.__panelScheduler = true;

  const { ensureDatabase } = await import("./lib/migrate");
  const { syncDueUsers } = await import("./lib/sync");
  const { setServerHooks } = await import("./lib/host");

  // Con la base de datos en la nube y sin internet, no se puede migrar ahora: se reintenta al usarla
  await ensureDatabase().catch((e) => console.error("[db] no se ha podido preparar la base de datos:", e));
  setServerHooks({ syncAll: (trigger) => syncDueUsers(trigger) });

  const tick = (trigger: "cron" | "startup") =>
    syncDueUsers(trigger).catch((e) => console.error("[sync]", e));

  // Sincronización con la nube (cuentas enlazadas): sube cambios en cuanto los hay y baja cada 2 min
  const { syncAllCloudUsers } = await import("./lib/cloudSync");
  setTimeout(() => void syncAllCloudUsers(true), 5_000);
  setInterval(() => void syncAllCloudUsers(false), 30_000);

  setTimeout(() => tick("startup"), 30_000);
  setInterval(() => tick("cron"), 5 * 60_000);
  console.log("[sync] programador activo (cada usuario con su frecuencia)");
}
