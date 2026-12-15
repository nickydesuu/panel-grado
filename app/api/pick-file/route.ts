import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { pickFile, pickFolder } from "@/lib/desktop";
import { rejectIfNotFromPanel } from "@/lib/local";

export const dynamic = "force-dynamic";
export const maxDuration = 600;

/**
 * "Examinar…": abre el selector nativo y devuelve la ruta elegida.
 * { initial, folder: true } → elegir carpeta (bóveda de Obsidian).
 */
export async function POST(req: Request) {
  const bad = rejectIfNotFromPanel(req);
  if (bad) return bad;
  const { denied } = await requireUser();
  if (denied) return denied;
  const { initial, folder } = (await req.json().catch(() => ({}))) as { initial?: string | null; folder?: boolean };
  try {
    return NextResponse.json({ path: folder ? await pickFolder(initial) : await pickFile(initial) });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
