import ical, { type VEvent } from "node-ical";
import type { ExternalTask } from "./types";

const DAY = 86_400_000;

// Moodle añade un sufijo según el idioma: "Pràctica 3 venç", "Tarea X is due", "Quiz Y closes"...
const SUFFIXES = [
  /\s+(is due|venç|vence|s'ha de lliurar|se debe entregar|due)$/i,
  /\s+(closes|tanca|es tanca|se cierra|cierra)$/i,
  /\s+(opens|obre|s'obre|se abre|abre)$/i,
  /\s*\((venciment|vencimiento|due|tancament|cierre|obertura|apertura)\)$/i,
];

function cleanTitle(summary: string): { title: string; kind: "due" | "close" | "open" | "other" } {
  const s = summary.trim();
  if (SUFFIXES[0].test(s)) return { title: s.replace(SUFFIXES[0], ""), kind: "due" };
  if (SUFFIXES[1].test(s)) return { title: s.replace(SUFFIXES[1], ""), kind: "close" };
  if (SUFFIXES[2].test(s)) return { title: s.replace(SUFFIXES[2], ""), kind: "open" };
  if (SUFFIXES[3].test(s)) return { title: s.replace(SUFFIXES[3], ""), kind: "due" };
  return { title: s, kind: "other" };
}

function guessType(title: string, kind: string, description: string): ExternalTask["type"] {
  const t = `${title} ${description}`.toLowerCase();
  if (/examen|exam|prova|prueba/.test(t)) return "exam";
  if (/q(ü|u)estionari|cuestionario|quiz|test/.test(t) || kind === "close") return "quiz";
  if (kind === "due") return "assign";
  return "event";
}

function text(v: unknown): string {
  if (!v) return "";
  if (typeof v === "string") return v;
  if (typeof v === "object" && v !== null && "val" in v) return String((v as { val: unknown }).val);
  return String(v);
}

/**
 * Descarga el feed .ics de Moodle/Google y lo convierte en tareas normalizadas.
 * - Ignora eventos de apertura ("opens") porque no son entregas.
 * - Ignora eventos de hace más de 120 días.
 * La deduplicación la hace lib/sync.ts usando el UID del evento.
 */
export async function fetchCalendarTasks(calendarUrl: string): Promise<ExternalTask[]> {
  const res = await fetch(calendarUrl, { signal: AbortSignal.timeout(30_000), cache: "no-store" });
  if (!res.ok) throw new Error(`El calendario respondió HTTP ${res.status}`);
  const body = await res.text();
  if (!body.includes("BEGIN:VCALENDAR")) {
    throw new Error("La URL no devuelve un feed iCal (¿authtoken caducado o URL incompleta?)");
  }

  const data = ical.sync.parseICS(body);
  const minDate = Date.now() - 120 * DAY;
  const tasks: ExternalTask[] = [];

  for (const ev of Object.values(data)) {
    if (!ev || ev.type !== "VEVENT") continue;
    const vevent = ev as VEvent;
    const start = vevent.start ? new Date(vevent.start as unknown as Date) : null;
    const end = vevent.end ? new Date(vevent.end as unknown as Date) : null;
    const dueAt = end && start && end.getTime() > start.getTime() ? end : start;
    if (dueAt && dueAt.getTime() < minDate) continue;

    const summary = text(vevent.summary);
    const description = text(vevent.description).trim();
    const { title, kind } = cleanTitle(summary);
    if (kind === "open") continue;

    const categories = (vevent.categories as unknown as string[] | undefined) ?? [];
    tasks.push({
      title,
      description: description || null,
      type: guessType(title, kind, description),
      dueAt,
      url: text((vevent as unknown as { url?: unknown }).url) || null,
      courseName: categories[0] ?? null,
      icalUid: vevent.uid,
    });
  }
  return tasks;
}
