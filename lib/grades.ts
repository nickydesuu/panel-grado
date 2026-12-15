/**
 * Interpretar las notas de Moodle. En el centro salen como letra (A, B, C, D, E) o número (1-10):
 *   A es la más alta, C equivale a un 5 (aprobado justo), D y E son suspenso.
 * Si Moodle da la nota "en bruto" (raw) y el máximo, la nota sobre 10 se calcula con ellos.
 */

const LETTER_10: Record<string, number> = { A: 9.5, B: 7.5, C: 5.5, D: 3.5, E: 1.5 };

export interface GradeInfo {
  grade: string | null; // como la muestra Moodle (null = sin nota)
  outOf10: number | null;
  passed: boolean | null;
}

export function interpretGrade(formatted: string | null | undefined, raw?: number | null, max?: number | null, min?: number | null): GradeInfo {
  const text = (formatted ?? "").replace(/<[^>]+>/g, "").trim();
  if (!text || text === "-" || /^[-–—]+$/.test(text)) return { grade: null, outOf10: null, passed: null };

  const fromRaw = raw != null && max != null && max > (min ?? 0)
    ? Math.max(0, Math.min(10, ((raw - (min ?? 0)) / (max - (min ?? 0))) * 10))
    : null;

  const letter = text.match(/^([A-E])\s*([+-])?$/i);
  if (letter) {
    const l = letter[1].toUpperCase();
    return { grade: text.toUpperCase(), outOf10: round(fromRaw ?? LETTER_10[l]), passed: l <= "C" };
  }

  const num = Number(text.replace(",", ".").replace(/[^\d.]/g, ""));
  if (text.match(/\d/) && Number.isFinite(num)) {
    // "7,50" sobre 10, o "28,00" sobre 37 → se usa raw/max; un porcentaje "76 %" → /10
    const outOf10 = fromRaw ?? (text.includes("%") ? num / 10 : num <= 10 ? num : null);
    return { grade: text, outOf10: outOf10 == null ? null : round(outOf10), passed: outOf10 == null ? null : outOf10 >= 5 };
  }

  // Otras escalas (p. ej. "Apte" / "No apte")
  const passed = /no\s*apt|suspens|insuficient|fail/i.test(text) ? false : /apt|aprova|aprob|suficient|bé|bien|notable|excel|pass/i.test(text) ? true : null;
  return { grade: text, outOf10: fromRaw != null ? round(fromRaw) : null, passed };
}

const round = (n: number) => Math.round(n * 10) / 10;
