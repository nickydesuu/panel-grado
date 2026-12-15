import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { openClaude } from "@/lib/desktop";
import { rejectIfNotFromPanel } from "@/lib/local";

/** Botón "Claude" de la cabecera: abre la app de escritorio de Claude (si está instalada). */
export async function POST(req: Request) {
  const bad = rejectIfNotFromPanel(req);
  if (bad) return bad;
  const { denied } = await requireUser();
  if (denied) return denied;
  try {
    await openClaude();
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "No se ha podido abrir Claude. ¿Está instalado en este PC?" }, { status: 500 });
  }
}
