import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { CloudError, linkLocalUser, normEmail, validEmail } from "@/lib/cloudAuth";
import { CloudAuthError, cloudStatus, isNetwork, syncCloudUser } from "@/lib/cloudSync";
import { rejectIfNotFromPanel } from "@/lib/local";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Estado de la sincronización de la cuenta con sesión. */
export async function GET() {
  const { user, denied } = await requireUser();
  if (denied) return denied;
  return NextResponse.json(await cloudStatus(user.id));
}

/**
 * { action: "sync" }                              → sincronizar ahora
 * { action: "link", email, password, create }     → enlazar esta cuenta con la nube (crear cuenta o entrar)
 */
export async function POST(req: Request) {
  const bad = rejectIfNotFromPanel(req);
  if (bad) return bad;
  const { user, denied } = await requireUser();
  if (denied) return denied;
  const body = (await req.json().catch(() => ({}))) as { action?: string; email?: string; password?: string; create?: boolean };
  try {
    if (body.action === "link") {
      if (user.cloudId) return NextResponse.json({ error: "Esta cuenta ya está en la nube" }, { status: 400 });
      const email = normEmail(body.email ?? "");
      if (!validEmail(email)) return NextResponse.json({ error: "El correo no es válido" }, { status: 400 });
      await linkLocalUser(user.id, email, body.password ?? "", Boolean(body.create));
    } else {
      await syncCloudUser(user.id, { full: true });
    }
    return NextResponse.json(await cloudStatus(user.id));
  } catch (e) {
    if (e instanceof CloudError) return NextResponse.json({ error: e.message }, { status: e.status });
    if (e instanceof CloudAuthError) return NextResponse.json({ error: e.message, ...(await cloudStatus(user.id)) }, { status: 401 });
    if (isNetwork(e)) return NextResponse.json({ error: "Sin conexión con la nube", ...(await cloudStatus(user.id)) }, { status: 503 });
    return NextResponse.json({ error: String((e as Error).message).slice(0, 200), ...(await cloudStatus(user.id)) }, { status: 500 });
  }
}
