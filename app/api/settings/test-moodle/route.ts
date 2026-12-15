import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { rejectIfNotFromPanel } from "@/lib/local";
import { testMoodle } from "@/lib/moodle";
import { friendlyNetError } from "@/lib/netError";
import { moodleConfigFor, normalizeMoodleUrl } from "@/lib/settings";

/**
 * "Probar conexión" con Moodle. Si no envías la contraseña, usa la que ya tienes guardada.
 * Devuelve tu nombre en Moodle y tus cursos (para elegir asignaturas).
 */
export async function POST(req: Request) {
  const bad = rejectIfNotFromPanel(req);
  if (bad) return bad;
  const { user, denied } = await requireUser();
  if (denied) return denied;
  const body = (await req.json().catch(() => ({}))) as { moodleUrl?: string; moodleUser?: string; moodlePass?: string };
  const saved = await moodleConfigFor(user.id);
  const baseUrl = normalizeMoodleUrl(body.moodleUrl ?? saved?.baseUrl ?? "");
  const username = (body.moodleUser ?? saved?.username ?? "").trim();
  const password = body.moodlePass || saved?.password || "";
  if (!baseUrl || !username || !password) {
    return NextResponse.json({ error: "Rellena la dirección de Moodle, el usuario y la contraseña" }, { status: 400 });
  }
  try {
    const r = await testMoodle({ baseUrl, username, password });
    return NextResponse.json({ ok: true, ...r });
  } catch (e) {
    const msg = friendlyNetError(e, baseUrl);
    const hint = /invalidlogin/i.test(msg)
      ? "Usuario o contraseña de Moodle incorrectos"
      : /enablewsdescription|webservice|servicenotavailable/i.test(msg)
        ? "Tu Moodle tiene desactivada la API para apps. La sincronización usará el modo navegador (más lento)."
        : msg;
    return NextResponse.json({ error: hint }, { status: 400 });
  }
}
