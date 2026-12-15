"use client";

import { useState } from "react";
import clsx from "clsx";
import { Globe } from "lucide-react";
import { LANGS, LANG_COOKIE, currentLang, t, type Lang } from "@/lib/i18n";

/**
 * Selector de idioma. Con `account` lo guarda en tu cuenta (Ajustes); sin él (pantalla de entrar,
 * asistente antes de crear la cuenta) solo en este PC. Después recarga para pintarlo todo de nuevo.
 */
export function LanguagePicker({ account, compact }: { account?: boolean; compact?: boolean }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function change(lang: Lang) {
    setBusy(true);
    setError("");
    if (account) {
      const res = await fetch("/api/settings", { method: "PATCH", body: JSON.stringify({ language: lang }) }).catch(() => null);
      if (!res?.ok) {
        setBusy(false);
        return setError(t("No se ha podido guardar"));
      }
    } else {
      document.cookie = `${LANG_COOKIE}=${lang}; path=/; max-age=${60 * 60 * 24 * 365 * 5}; samesite=lax`;
    }
    window.location.reload();
  }

  return (
    <label className={clsx("flex items-center gap-2", compact ? "text-[12px] text-slate-400" : "text-sm text-slate-200")}>
      <Globe className={compact ? "h-3.5 w-3.5" : "h-4 w-4 text-accent"} strokeWidth={1.5} />
      {!compact && <span className="sr-only">{t("Idioma")}</span>}
      <select
        value={currentLang()}
        disabled={busy}
        onChange={(e) => change(e.target.value as Lang)}
        aria-label={t("Idioma")}
        className={clsx(
          "rounded-lg border border-white/10 bg-white/[0.04] text-slate-100 focus:border-accent/50 focus:outline-none [&>option]:bg-slate-900",
          compact ? "h-8 px-2 text-[12px]" : "h-10 w-full px-3 text-sm",
        )}
      >
        {LANGS.map((l) => <option key={l.value} value={l.value}>{l.label}</option>)}
      </select>
      {error && <span className="text-[12px] text-rose-300">{error}</span>}
    </label>
  );
}
