/**
 * Utilidades de asignaturas. En la app no hay un catálogo fijo: cada usuario importa sus
 * asignaturas desde sus cursos de Moodle (o las crea a mano) en el asistente / Ajustes.
 */

/** Colores que se reparten al crear asignaturas. */
export const SUBJECT_COLORS = [
  "#22d3ee", "#818cf8", "#34d399", "#fbbf24", "#f472b6", "#fb923c",
  "#f87171", "#a3e635", "#c084fc", "#2dd4bf", "#38bdf8", "#facc15",
];

export function normalize(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

/** Nombre corto a partir del nombre del curso de Moodle ("S1SX - Sistemes Operatius" → "Sistemes Operatius"). */
export function shortCourseName(fullname: string): string {
  const cleaned = fullname.replace(/^[A-Z0-9_]+\s*[-–:]\s*/i, "").trim() || fullname.trim();
  return cleaned.length > 28 ? `${cleaned.slice(0, 27)}…` : cleaned;
}

/**
 * Devuelve la asignatura cuya palabra clave más larga aparece en el texto.
 * Se usa la más larga para que "angles tecnic" gane a "angles".
 */
export function matchSubject<T extends { keywords: string }>(text: string, subjects: T[]): T | null {
  const haystack = normalize(text);
  let best: { s: T; len: number } | null = null;
  for (const s of subjects) {
    for (const kw of s.keywords.split(",").map((k) => normalize(k.trim())).filter(Boolean)) {
      if (haystack.includes(kw) && (!best || kw.length > best.len)) best = { s, len: kw.length };
    }
  }
  return best?.s ?? null;
}

/** Moodle devuelve algunos títulos con entidades HTML ("Repte3 &gt;&gt; ..."). */
export function decodeEntities(s: string): string {
  return s
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&gt;/g, ">")
    .replace(/&lt;/g, "<")
    .replace(/&quot;/g, '"')
    .replace(/&#039;|&apos;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&");
}
