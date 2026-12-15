import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { fetchCalendarTasks } from "@/lib/ical";
import { friendlyNetError } from "@/lib/netError";
import { rejectIfNotFromPanel } from "@/lib/local";

/** "Probar" del asistente: descarga el calendario y dice cuántos eventos y de qué cursos. */
export async function POST(req: Request) {
  const bad = rejectIfNotFromPanel(req);
  if (bad) return bad;
  const { denied } = await requireUser();
  if (denied) return denied;
  const { url = "" } = (await req.json().catch(() => ({}))) as { url?: string };
  if (!/^https?:\/\/\S+$/i.test(url.trim())) return NextResponse.json({ error: "Pega el enlace completo (empieza por https://)" }, { status: 400 });
  try {
    const events = await fetchCalendarTasks(url.trim());
    const courses = [...new Set(events.map((e) => e.courseName).filter(Boolean))] as string[];
    return NextResponse.json({ ok: true, events: events.length, courses });
  } catch (e) {
    return NextResponse.json({ error: friendlyNetError(e, url.trim()) }, { status: 400 });
  }
}
