/**
 * Utilidades de fecha. Todas fijan la zona Europe/Madrid para que el HTML del
 * servidor y el del navegador coincidan (sin errores de hidratación).
 */
// La zona horaria del PC donde está instalada la app (servidor y ventana corren en el mismo PC,
// así que coinciden y no hay errores de hidratación).
export const TZ = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
const DAY = 86_400_000;

const keyFmt = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" });

/** "2026-12-14" en hora de Madrid */
export function dayKey(d: Date | string): string {
  return keyFmt.format(new Date(d));
}

/** Días naturales entre dos fechas (b - a), en hora de Madrid. */
export function daysBetween(a: Date | string, b: Date | string): number {
  return Math.round((Date.parse(dayKey(b)) - Date.parse(dayKey(a))) / DAY);
}

export function fmt(d: Date | string, opts: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat("es-ES", { timeZone: TZ, ...opts }).format(new Date(d));
}

export function relativeDue(due: string, now: string): { label: string; tone: "late" | "soon" | "ok" } {
  const days = daysBetween(now, due);
  const late = new Date(due).getTime() < new Date(now).getTime();
  if (late) return { label: days === 0 ? "Venció hoy" : `Venció hace ${-days} d`, tone: "late" };
  if (days === 0) return { label: `Hoy ${fmt(due, { hour: "2-digit", minute: "2-digit" })}`, tone: "soon" };
  if (days === 1) return { label: "Mañana", tone: "soon" };
  return { label: `En ${days} días`, tone: days <= 3 ? "soon" : "ok" };
}

export function timeAgo(date: string, now: string): string {
  const mins = Math.round((new Date(now).getTime() - new Date(date).getTime()) / 60_000);
  if (mins < 1) return "ahora mismo";
  if (mins < 60) return `hace ${mins} min`;
  const h = Math.round(mins / 60);
  if (h < 24) return `hace ${h} h`;
  return `hace ${Math.round(h / 24)} d`;
}

/** Lunes de la semana de una fecha (como clave YYYY-MM-DD). */
export function weekStartKey(d: Date | string): string {
  const key = dayKey(d);
  const utc = new Date(`${key}T00:00:00Z`);
  const dow = (utc.getUTCDay() + 6) % 7; // 0 = lunes
  return new Date(utc.getTime() - dow * DAY).toISOString().slice(0, 10);
}

export function addDaysKey(key: string, n: number): string {
  return new Date(Date.parse(`${key}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
}
