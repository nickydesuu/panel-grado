import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { rejectIfNotFromPanel } from "@/lib/local";
import { publicSettings, updateSettings, type SettingsInput } from "@/lib/settings";

export const dynamic = "force-dynamic";

export async function GET() {
  const { user, denied } = await requireUser();
  if (denied) return denied;
  return NextResponse.json({ settings: await publicSettings(user.id) });
}

/** Guardar ajustes del usuario (conexiones, sincronización, Obsidian, arranque con Windows…). */
export async function PATCH(req: Request) {
  const bad = rejectIfNotFromPanel(req);
  if (bad) return bad;
  const { user, denied } = await requireUser();
  if (denied) return denied;
  const err = await updateSettings(user.id, (await req.json().catch(() => ({}))) as SettingsInput);
  if (err) return NextResponse.json({ error: err }, { status: 400 });
  return NextResponse.json({ settings: await publicSettings(user.id) });
}
