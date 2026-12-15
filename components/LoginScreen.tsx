"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import clsx from "clsx";
import { Cloud, LogIn, UserPlus } from "lucide-react";
import { Button, Field, Status, api, fieldClass } from "./settings/ui";
import { LanguagePicker } from "./LanguagePicker";
import { Avatar } from "./Avatar";
import { EmailLogin } from "./EmailLogin";
import { t } from "@/lib/i18n";
import { tr } from "@/lib/i18n";

/** Pantalla de entrada: eliges tu usuario, pones tu contraseña y entras. */
export function LoginScreen({ users, cloud }: { users: { username: string; displayName: string; avatar: string | null }[]; cloud: boolean }) {
  const [withEmail, setWithEmail] = useState(false);
  const router = useRouter();
  const [username, setUsername] = useState(users.length === 1 ? users[0].username : "");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function login(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const r = await api("/api/auth/login", "POST", { username, password });
    setBusy(false);
    if (r.error) return setError(r.error);
    window.location.assign("/"); // recarga completa: se aplica el tema de este usuario
  }

  return (
    <main className="flex min-h-[calc(100vh-var(--tb))] items-center justify-center p-6">
      <form onSubmit={login} className="glass w-[420px] p-8" noValidate>
        <div className="mb-6 flex flex-col items-center text-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/icon-192.png" alt="" className="h-16 w-16" />
          <h1 className="mt-3 text-2xl font-light text-white">{tr("Panel Grado")}</h1>
          <p className="text-sm text-slate-400">{t("¿Quién eres?")}</p>
        </div>

        {withEmail ? <EmailLogin onCancel={() => setWithEmail(false)} /> : (<>
        <div className="mb-5 grid grid-cols-3 gap-2">
          {users.map((u) => (
            <button
              type="button"
              key={u.username}
              onClick={() => { setUsername(u.username); setError(""); }}
              className={clsx(
                "flex flex-col items-center gap-1.5 rounded-xl border px-2 py-3 transition",
                username === u.username ? "border-accent/50 bg-accent/10" : "border-white/10 hover:bg-white/[0.04]",
              )}
            >
              <Avatar name={u.displayName} src={u.avatar} className="h-10 w-10 text-lg" />
              <span className="w-full truncate text-[12px] text-slate-200">{u.displayName}</span>
            </button>
          ))}
        </div>

        {username && (
          <div className="space-y-4">
            <Field label={t("Contraseña")}>
              <input autoFocus className={fieldClass} type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />
            </Field>
            <button
              type="submit"
              disabled={busy || !password}
              className="flex h-10 w-full items-center justify-center gap-2 rounded-lg border border-accent/40 bg-accent/15 text-sm font-medium text-accent transition hover:bg-accent/25 disabled:opacity-50"
            >
              <LogIn className="h-4 w-4" /> {busy ? t("Entrando…") : t("Entrar")}
            </button>
          </div>
        )}
        <div className="mt-3"><Status ok={false} text={error} /></div>
        </>)}

        <div className="mt-6 flex items-center justify-between border-t border-white/5 pt-4">
          <Button kind="ghost" onClick={() => router.push("/setup?nueva=1")} className="h-9 text-[13px]">
            <UserPlus className="h-4 w-4" /> {t("Crear otra cuenta en este PC")}
          </Button>
          {cloud && !withEmail && (
            <Button kind="ghost" onClick={() => setWithEmail(true)} className="h-9 text-[13px]"><Cloud className="h-4 w-4" /> {t("Entrar con otra cuenta")}</Button>
          )}
          <LanguagePicker compact />
        </div>
      </form>
    </main>
  );
}
