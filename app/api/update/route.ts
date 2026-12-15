import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { getHost, type UpdateState } from "@/lib/host";
import { rejectIfNotFromPanel } from "@/lib/local";

export const dynamic = "force-dynamic";

const UNSUPPORTED: UpdateState = { status: "unsupported", version: "", percent: 0, error: "", checkedAt: "" };

/** Estado de las actualizaciones (Ajustes → Actualizaciones lo consulta mientras busca o descarga). */
export async function GET() {
  const { denied } = await requireUser();
  if (denied) return denied;
  const host = getHost();
  return NextResponse.json({ current: host?.version ?? "dev", update: host?.getUpdateState?.() ?? UNSUPPORTED });
}

/** { action: "check" } busca una versión nueva · { action: "install" } la instala y reinicia la app. */
export async function POST(req: Request) {
  const bad = rejectIfNotFromPanel(req);
  if (bad) return bad;
  const { denied } = await requireUser();
  if (denied) return denied;
  const host = getHost();
  if (!host?.checkForUpdates) return NextResponse.json({ error: "Las actualizaciones solo funcionan en la app instalada" }, { status: 400 });
  const { action } = (await req.json().catch(() => ({}))) as { action?: string };
  const err = action === "install" ? host.installUpdate() : host.checkForUpdates();
  if (err) return NextResponse.json({ error: err }, { status: 400 });
  return NextResponse.json({ ok: true, update: host.getUpdateState() });
}
