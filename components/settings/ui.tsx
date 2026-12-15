"use client";

import clsx from "clsx";
import { CheckCircle2, Loader2, XCircle } from "lucide-react";
import { t } from "@/lib/i18n";

/** Piezas comunes del asistente y de Ajustes (mismo estilo de cristal que el resto del panel). */

export const fieldClass =
  "h-10 w-full rounded-lg border border-white/10 bg-white/[0.04] px-3 text-sm text-slate-100 placeholder:text-slate-500 focus:border-accent/50 focus:outline-none focus:ring-2 focus:ring-accent/15 disabled:opacity-50";

export function Field({ label, hint, children }: { label: string; hint?: React.ReactNode; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-[11px] font-medium uppercase tracking-wider text-slate-500">{label}</span>
      {children}
      {hint && <span className="mt-1.5 block text-[11.5px] leading-snug text-slate-500">{hint}</span>}
    </label>
  );
}

export function Button({
  kind = "secondary", busy, children, className, ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { kind?: "primary" | "secondary" | "ghost" | "danger"; busy?: boolean }) {
  return (
    <button
      type="button"
      {...props}
      disabled={props.disabled || busy}
      className={clsx(
        "inline-flex h-10 items-center justify-center gap-2 rounded-lg px-4 text-sm transition disabled:opacity-50",
        kind === "primary" && "border border-accent/40 bg-accent/15 font-medium text-accent hover:bg-accent/25",
        kind === "secondary" && "border border-white/10 bg-white/[0.05] text-slate-200 hover:bg-white/10",
        kind === "ghost" && "text-slate-400 hover:bg-white/5 hover:text-white",
        kind === "danger" && "border border-rose-400/30 bg-rose-500/10 text-rose-200 hover:bg-rose-500/20",
        className,
      )}
    >
      {busy && <Loader2 className="h-4 w-4 animate-spin" />}
      {children}
    </button>
  );
}

export function Card({ title, description, children, className }: { title: string; description?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={clsx("glass p-6", className)}>
      <h2 className="text-base font-medium text-white">{title}</h2>
      {description && <p className="mt-1 text-[13px] leading-relaxed text-slate-400">{description}</p>}
      <div className="mt-5 space-y-4">{children}</div>
    </section>
  );
}

/** Mensaje de resultado (prueba de conexión, guardado…). */
export function Status({ ok, text }: { ok: boolean | null; text: string }) {
  if (!text) return null;
  const Icon = ok === null ? Loader2 : ok ? CheckCircle2 : XCircle;
  return (
    <p className={clsx("flex items-start gap-2 text-[13px] leading-snug", ok === null ? "text-slate-400" : ok ? "text-emerald-300" : "text-rose-300")}>
      <Icon className={clsx("mt-0.5 h-4 w-4 shrink-0", ok === null && "animate-spin")} />
      <span>{text}</span>
    </p>
  );
}

/** fetch + JSON con mensaje de error legible. */
export async function api<T = Record<string, unknown>>(url: string, method = "POST", body?: unknown): Promise<T & { error?: string; ok_: boolean }> {
  try {
    const res = await fetch(url, { method, body: body === undefined ? undefined : JSON.stringify(body) });
    const json = (await res.json().catch(() => ({}))) as T & { error?: string };
    return { ...json, ok_: res.ok, error: res.ok ? undefined : json.error ? t(json.error) : `Error ${res.status}` };
  } catch {
    return { ok_: false, error: t("No se ha podido conectar con el panel") } as T & { error?: string; ok_: boolean };
  }
}
