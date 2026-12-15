"use client";

import { setCurrentLang, type Lang } from "@/lib/i18n";

/**
 * Fija el idioma de la interfaz antes de pintar los componentes (todos usan t() de lib/i18n).
 * Al cambiar de idioma en Ajustes se recarga la página entera.
 */
export function I18nProvider({ lang, children }: { lang: Lang; children: React.ReactNode }) {
  setCurrentLang(lang);
  return <>{children}</>;
}
