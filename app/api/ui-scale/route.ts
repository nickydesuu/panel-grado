import { NextResponse } from "next/server";
import { getHost } from "@/lib/host";
import { rejectIfNotFromPanel } from "@/lib/local";

export const dynamic = "force-dynamic";

/** Tamaño de la interfaz (solo en la app de escritorio). Es de este PC, no de la cuenta. */
export async function GET() {
  const host = getHost();
  return NextResponse.json({ available: Boolean(host?.getUiScale), ...(host?.getUiScale?.() ?? {}) });
}

/** { scale: "auto" } o { scale: 0.9 } */
export async function POST(req: Request) {
  const bad = rejectIfNotFromPanel(req);
  if (bad) return bad;
  const host = getHost();
  if (!host?.setUiScale) return NextResponse.json({ error: "Solo disponible en la app instalada" }, { status: 400 });
  const { scale } = (await req.json().catch(() => ({}))) as { scale?: number | "auto" };
  return NextResponse.json({ available: true, ...host.setUiScale(typeof scale === "number" ? scale : "auto") });
}
