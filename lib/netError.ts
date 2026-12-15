/** Convierte errores de red de Node ("fetch failed", ENOTFOUND…) en un mensaje que se entienda. */
export function friendlyNetError(e: unknown, url: string): string {
  const err = e as Error & { cause?: { code?: string } };
  const code = err.cause?.code ?? "";
  let host = url;
  try { host = new URL(url).host; } catch { /* url rara: se muestra tal cual */ }
  if (code === "ENOTFOUND" || code === "EAI_AGAIN") return `No se encuentra «${host}». Revisa la dirección o tu conexión a internet.`;
  if (code === "ECONNREFUSED") return `«${host}» no acepta conexiones. ¿La dirección es correcta?`;
  if (code.startsWith("CERT") || code.includes("TLS") || code === "UNABLE_TO_VERIFY_LEAF_SIGNATURE") return `Problema con el certificado de «${host}».`;
  if (err.name === "TimeoutError" || code === "UND_ERR_CONNECT_TIMEOUT") return `«${host}» tarda demasiado en responder.`;
  if (err.message === "fetch failed") return `No se ha podido conectar con «${host}».`;
  return err.message;
}
