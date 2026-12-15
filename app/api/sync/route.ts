import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { rejectIfNotFromPanel } from "@/lib/local";
import { runSync } from "@/lib/sync";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Botón "Sincronizar ahora": sincroniza el calendario y el Moodle del usuario con sesión. */
export async function POST(req: Request) {
  const bad = rejectIfNotFromPanel(req);
  if (bad) return bad;
  const { user, denied } = await requireUser();
  if (denied) return denied;
  const results = await runSync(user.id, "manual");
  return NextResponse.json({ results });
}
