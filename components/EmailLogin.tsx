"use client";

import { useState } from "react";
import { Cloud, LogIn } from "lucide-react";
import { tr } from "@/lib/i18n";
import { Field, Status, api, fieldClass } from "./settings/ui";

/** Entrar con una cuenta de la nube (correo + contraseña) que aún no está en este PC. */
export function EmailLogin({ onCancel }: { onCancel?: () => void }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function login(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const r = await api("/api/auth/login", "POST", { email, password });
    setBusy(false);
    if (r.error) return setError(r.error);
    window.location.assign("/");
  }

  return (
    <form onSubmit={login} className="space-y-3" noValidate>
      <p className="flex items-center gap-2 text-[13px] text-slate-300"><Cloud className="h-4 w-4 text-accent" /> {tr("Entra con tu cuenta: se bajarán tus datos a este PC.")}</p>
      <Field label={tr("Correo electrónico")}>
        <input autoFocus className={fieldClass} type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
      </Field>
      <Field label={tr("Contraseña")}>
        <input className={fieldClass} type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />
      </Field>
      <div className="flex items-center gap-2">
        <button type="submit" disabled={busy || !email || !password}
          className="flex h-10 items-center gap-2 rounded-lg border border-accent/40 bg-accent/15 px-4 text-sm font-medium text-accent transition hover:bg-accent/25 disabled:opacity-50">
          <LogIn className="h-4 w-4" /> {busy ? tr("Entrando…") : tr("Entrar")}
        </button>
        {onCancel && <button type="button" onClick={onCancel} className="h-10 rounded-lg px-3 text-sm text-slate-400 hover:bg-white/5">{tr("Volver")}</button>}
      </div>
      <Status ok={false} text={error} />
    </form>
  );
}
