import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { cloudError, normalizeCloud, testCloud, uploadToCloud } from "@/lib/cloud";
import { cloudMode, prisma } from "@/lib/db";
import { getHost } from "@/lib/host";
import { rejectIfNotFromPanel } from "@/lib/local";
import { ensureDatabase } from "@/lib/migrate";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * Sincronizar entre dispositivos (base de datos en la nube, Turso).
 * Con cuentas en este PC hace falta tener la sesión iniciada; en un PC recién instalado (sin cuentas)
 * se puede conectar a la nube directamente desde el asistente.
 */
async function allowed() {
  await ensureDatabase().catch(() => undefined);
  const users = await prisma.user.count().catch(() => 0);
  if (!users) return null;
  const { denied } = await requireUser();
  return denied ?? null;
}

export async function GET() {
  const denied = await allowed();
  if (denied) return denied;
  const host = getHost();
  return NextResponse.json({ available: Boolean(host?.setCloud), enabled: cloudMode, url: host?.getCloud?.()?.url ?? null });
}

/**
 * { action: "test", url, token }            → { users, ms }
 * { action: "enable", url, token, upload }  → sube los datos de este PC (si upload y la nube está vacía),
 *                                             guarda la conexión y reinicia la app
 * { action: "disable" }                     → vuelve a la base de datos de este PC y reinicia
 */
export async function POST(req: Request) {
  const bad = rejectIfNotFromPanel(req);
  if (bad) return bad;
  const denied = await allowed();
  if (denied) return denied;
  const host = getHost();
  if (!host?.setCloud || !host.restart) {
    return NextResponse.json({ error: "Solo disponible en la app instalada" }, { status: 400 });
  }
  const body = (await req.json().catch(() => ({}))) as { action?: string; url?: string; token?: string; upload?: boolean };

  if (body.action === "disable") {
    host.setCloud(null);
    host.restart();
    return NextResponse.json({ ok: true });
  }

  const cfg = normalizeCloud(body);
  if (typeof cfg === "string") return NextResponse.json({ error: cfg }, { status: 400 });
  try {
    if (body.action === "test") return NextResponse.json(await testCloud(cfg));
    if (body.action === "enable") {
      const { users } = await testCloud(cfg);
      let copied: Record<string, number> | null = null;
      if (body.upload && !cloudMode) {
        if (users > 0) return NextResponse.json({ error: "La nube ya tiene cuentas: no se sube nada para no mezclar datos" }, { status: 409 });
        copied = await uploadToCloud(prisma, cfg);
      }
      host.setCloud(cfg);
      host.restart();
      return NextResponse.json({ ok: true, copied });
    }
    return NextResponse.json({ error: "Acción no válida" }, { status: 400 });
  } catch (e) {
    return NextResponse.json({ error: cloudError(e) }, { status: 502 });
  }
}
