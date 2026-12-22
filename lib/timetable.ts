/**
 * Horario de clases (apartado Clases). Se guarda como JSON en UserSettings.timetable.
 *
 *  rows:   franjas de arriba abajo. Una franja normal tiene hora de inicio y fin; un descanso
 *          ("Esbarjo", "Patio"…) ocupa toda la fila.
 *  blocks: una clase = día (0 = lunes) + fila donde empieza + cuántas filas ocupa.
 */
export interface TimetableRow {
  start: string; // "15:30"
  end: string; // "16:30"
  break?: boolean;
  label?: string; // texto del descanso
}

export interface TimetableBlock {
  id: string;
  day: number; // 0 = lunes … 4 = viernes (5, 6 = fin de semana)
  row: number;
  span: number;
  label: string; // puede tener saltos de línea ("Sist.Operatius\nAdm. Xarxes")
  color: string; // "#00b050"
}

export interface Timetable {
  title: string;
  days: number; // 5 (lunes-viernes) o 6 / 7
  rows: TimetableRow[];
  blocks: TimetableBlock[];
}

let n = 0;
const id = () => `b${Date.now().toString(36)}${(n++).toString(36)}`;

/** Horario vacío para empezar desde cero (tarde, como un CFGS de tarde). */
export function emptyTimetable(title = "", breakLabel = "Esbarjo"): Timetable {
  return {
    title,
    days: 5,
    rows: [
      { start: "15:30", end: "16:30" },
      { start: "16:30", end: "17:30" },
      { start: "17:30", end: "18:30" },
      { start: "18:30", end: "19:00", break: true, label: breakLabel },
      { start: "19:00", end: "20:00" },
      { start: "20:00", end: "21:00" },
    ],
    blocks: [],
  };
}

/** Plantilla: horario del grupo S1SX, curso 2026-2027. */
export function s1sxTimetable(): Timetable {
  const t = emptyTimetable("Curs 2026-2027 // S1SX");
  const C = {
    ipo: "#00b0f0", scripting: "#ffc000", so: "#00b050", anglesTec: "#e2efda", marques: "#7030a0",
    sost: "#d6dce4", angles: "#ffff00", bd: "#ff0000", tutoria: "#002060",
  };
  const b = (day: number, row: number, span: number, label: string, color: string) => ({ id: id(), day, row, span, label, color });
  t.blocks = [
    b(0, 0, 1, "IPO1", C.ipo), b(0, 1, 2, "Lleng.Marques", C.marques), b(0, 4, 2, "Sist.Operatius\nAdm. Xarxes", C.so),
    b(1, 0, 1, "Scripting", C.scripting), b(1, 1, 1, "Sostenibilitat", C.sost), b(1, 2, 1, "Anglès", C.angles), b(1, 4, 2, "Sist.Operatius\nAdm. Xarxes", C.so),
    b(2, 0, 2, "IPO1", C.ipo), b(2, 2, 1, "Bases Dades", C.bd), b(2, 4, 1, "Tutoria", C.tutoria), b(2, 5, 1, "Anglès", C.angles),
    b(3, 0, 2, "Sist.Operatius\nAdm. Xarxes", C.so), b(3, 2, 1, "Scripting", C.scripting), b(3, 4, 2, "Bases Dades", C.bd),
    b(4, 0, 1, "Anglès Tèc.", C.anglesTec), b(4, 1, 2, "Bases Dades", C.bd), b(4, 4, 2, "Sist.Operatius\nAdm. Xarxes", C.so),
  ];
  return t;
}

/** Plantilla: horario del grupo M1IN1 (mañana), curso 2026-2027. */
export function m1in1Timetable(freeLabel = "Hora libre", breakLabel = "Descans"): Timetable {
  const C = {
    xarxes: "#ffff00", ofimatica: "#00b0f0", hardware: "#f4b183", web: "#92d050",
    sistemas: "#d99594", tutoria: "#ffffff", libre: "#d6dce4",
  };
  const b = (day: number, row: number, span: number, label: string, color: string) => ({ id: id(), day, row, span, label, color });
  const free = (day: number, row: number, span = 1) => b(day, row, span, freeLabel, C.libre);
  return {
    title: "Curs 2026-2027 // M1IN1",
    days: 5,
    rows: [
      { start: "8:00", end: "9:00" },
      { start: "9:00", end: "10:00" },
      { start: "10:00", end: "11:00" },
      { start: "11:00", end: "11:30", break: true, label: breakLabel },
      { start: "11:30", end: "12:30" },
      { start: "12:30", end: "13:30" },
    ],
    blocks: [
      b(0, 0, 2, "Xarxes", C.xarxes), free(0, 2), b(0, 4, 2, "Hardware", C.hardware),
      b(1, 0, 1, "Ofimàtica", C.ofimatica), free(1, 1), b(1, 2, 1, "Sistemas", C.sistemas), free(1, 4), b(1, 5, 1, "MOPT", C.web),
      b(2, 0, 1, "Xarxes", C.xarxes), b(2, 1, 1, "Tutoria", C.tutoria), free(2, 2), b(2, 4, 2, "Sistemas", C.sistemas),
      b(3, 0, 1, "Hardware", C.hardware), b(3, 1, 1, "WEB", C.web), b(3, 2, 1, "Xarxes", C.xarxes), b(3, 4, 1, "Hardware", C.hardware), b(3, 5, 1, "Ofimàtica", C.ofimatica),
      b(4, 0, 1, "WEB", C.web), free(4, 1), b(4, 2, 1, "Ofimàtica", C.ofimatica), free(4, 4, 2),
    ],
  };
}

export function newBlockId() {
  return id();
}

const HHMM = /^\d{1,2}:\d{2}$/;
const HEX = /^#[0-9a-f]{6}$/i;

/** Comprueba y limpia un horario que llega del navegador. Devuelve null si no es válido. */
export function cleanTimetable(v: unknown): Timetable | null {
  if (!v || typeof v !== "object") return null;
  const t = v as Partial<Timetable>;
  const days = Math.min(7, Math.max(1, Math.round(Number(t.days) || 5)));
  const rows = Array.isArray(t.rows) ? t.rows.slice(0, 24).map((r) => ({
    start: HHMM.test(String(r?.start)) ? String(r.start) : "",
    end: HHMM.test(String(r?.end)) ? String(r.end) : "",
    ...(r?.break ? { break: true, label: String(r.label ?? "").slice(0, 40) } : {}),
  })) : [];
  const blocks = Array.isArray(t.blocks) ? t.blocks.slice(0, 200).flatMap((b) => {
    const row = Math.round(Number(b?.row)), day = Math.round(Number(b?.day));
    if (!(row >= 0 && row < rows.length && day >= 0 && day < days)) return [];
    const span = Math.max(1, Math.min(rows.length - row, Math.round(Number(b?.span) || 1)));
    return [{
      id: String(b?.id ?? id()).slice(0, 40),
      day, row, span,
      label: String(b?.label ?? "").slice(0, 80),
      color: HEX.test(String(b?.color)) ? String(b.color) : "#64748b",
    }];
  }) : [];
  return { title: String(t.title ?? "").slice(0, 80), days, rows, blocks };
}

/** Color de texto legible sobre un fondo (negro en colores claros, blanco en oscuros). */
export function textOn(hex: string): string {
  const n = parseInt(hex.slice(1), 16);
  const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  return 0.299 * r + 0.587 * g + 0.114 * b > 150 ? "#0b0f19" : "#ffffff";
}
