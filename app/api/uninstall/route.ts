import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { getHost } from "@/lib/host";
import { rejectIfNotFromPanel } from "@/lib/local";

export const dynamic = "force-dynamic";

/** Ajustes → Desinstalar. { deleteData: true } = desinstalación completa (borra los datos de todas las cuentas). */
export async function POST(req: Request) {
  const bad = rejectIfNotFromPanel(req);
  if (bad) return bad;
  const { denied } = await requireUser();
  if (denied) return denied;
  const host = getHost();
  if (!host?.canUninstall?.()) {
    return NextResponse.json({ error: "Solo se puede desinstalar desde la app instalada" }, { status: 400 });
  }
  const { deleteData } = (await req.json().catch(() => ({}))) as { deleteData?: boolean };
  const err = host.uninstall(deleteData === true);
  if (err) return NextResponse.json({ error: err }, { status: 500 });
  return NextResponse.json({ ok: true });
}
