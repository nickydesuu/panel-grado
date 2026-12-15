/**
 * Idiomas de la interfaz: español (España), catalán e inglés.
 *
 * La CLAVE de cada texto es el propio texto en español:  t("Nueva tarea")  →  "New task" en inglés.
 * Si falta una traducción se ve en español (nunca una clave rara). Variables entre llaves:
 *   t("{n} asignaturas añadidas", { n: 3 })
 * Diccionarios: lib/i18n/ca.ts y lib/i18n/en.ts.  Para ver qué falta: node scripts/check-i18n.cjs
 *
 * En el navegador el idioma activo lo fija <I18nProvider> (components/I18n.tsx) antes de pintar;
 * en el servidor (notificaciones, bandeja…) se usa translate(lang, …) con el idioma del usuario.
 */
import { CA } from "./i18n/ca";
import { EN } from "./i18n/en";

export type Lang = "es" | "ca" | "en";
export const LANGS: { value: Lang; label: string }[] = [
  { value: "es", label: "Español (España)" },
  { value: "ca", label: "Català" },
  { value: "en", label: "English" },
];
export const LOCALES: Record<Lang, string> = { es: "es-ES", ca: "ca-ES", en: "en-GB" };
export const LANG_COOKIE = "panel_lang";

export function isLang(v: unknown): v is Lang {
  return v === "es" || v === "ca" || v === "en";
}

const DICTS: Record<Lang, Record<string, string> | null> = { es: null, ca: CA, en: EN };

export type Vars = Record<string, string | number>;

export function translate(lang: Lang, text: string, vars?: Vars): string {
  let s = DICTS[lang]?.[text] ?? text;
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.split(`{${k}}`).join(String(v));
  return s;
}

let current: Lang = "es";

/** Idioma activo de la interfaz (lo pone I18nProvider). */
export function setCurrentLang(l: Lang) {
  current = l;
}
export function currentLang(): Lang {
  return current;
}
export function currentLocale(): string {
  return LOCALES[current];
}

/** Traduce al idioma activo. */
export function t(text: string, vars?: Vars): string {
  return translate(current, text, vars);
}

/** Igual que t(); para componentes donde «t» ya es una tarea (tasks.map((t) => …)). */
export const tr = t;
