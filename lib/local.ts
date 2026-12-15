import { NextResponse } from "next/server";

/**
 * Las rutas que abren programas en tu PC solo aceptan peticiones hechas desde el
 * propio panel. Así una web cualquiera que visites no puede llamar a
 * http://localhost:3000/api/... para abrir archivos o diálogos.
 */
export function rejectIfNotFromPanel(req: Request): NextResponse | null {
  const site = req.headers.get("sec-fetch-site");
  const origin = req.headers.get("origin");
  const host = req.headers.get("host") ?? "";
  const sameOrigin = origin ? new URL(origin).host === host : site === "same-origin" || site === null;
  if (site === "cross-site" || site === "same-site" || !sameOrigin) {
    return NextResponse.json({ error: "Petición no permitida" }, { status: 403 });
  }
  return null;
}
