"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import clsx from "clsx";
import { AlertTriangle, CheckCircle2, Info, Trash2, X, XCircle } from "lucide-react";
import { tr } from "@/lib/i18n";

/**
 * Diálogos y notificaciones del panel (en lugar de los confirm()/alert() nativos de Edge).
 *   const { confirm, toast } = useDialogs();
 *   if (await confirm({ title: "¿Borrar…?", danger: true })) …
 *   toast("Nota borrada", "success");
 */

interface ConfirmOptions {
  title: string;
  message?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
}
type ToastKind = "success" | "error" | "info";
interface Toast { id: number; text: string; kind: ToastKind }

const Ctx = createContext<{
  confirm: (o: ConfirmOptions) => Promise<boolean>;
  toast: (text: string, kind?: ToastKind) => void;
}>({ confirm: async () => false, toast: () => undefined });

export const useDialogs = () => useContext(Ctx);

export function DialogProvider({ children }: { children: React.ReactNode }) {
  const [dialog, setDialog] = useState<(ConfirmOptions & { resolve: (v: boolean) => void }) | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const nextId = useRef(1);

  const confirm = useCallback(
    (o: ConfirmOptions) => new Promise<boolean>((resolve) => setDialog({ ...o, resolve })),
    [],
  );

  const toast = useCallback((text: string, kind: ToastKind = "info") => {
    const id = nextId.current++;
    setToasts((ts) => [...ts.slice(-3), { id, text, kind }]);
    setTimeout(() => setToasts((ts) => ts.filter((t) => t.id !== id)), kind === "error" ? 7000 : 4000);
  }, []);

  const close = (value: boolean) => {
    dialog?.resolve(value);
    setDialog(null);
  };

  return (
    <Ctx.Provider value={{ confirm, toast }}>
      {children}
      {dialog && <ConfirmDialog {...dialog} onClose={close} />}
      <div className="pointer-events-none fixed bottom-5 right-5 z-[60] flex w-[360px] flex-col gap-2">
        {toasts.map((t) => (
          <ToastCard key={t.id} toast={t} onClose={() => setToasts((ts) => ts.filter((x) => x.id !== t.id))} />
        ))}
      </div>
    </Ctx.Provider>
  );
}

function ConfirmDialog({
  title, message, confirmLabel = tr("Aceptar"), cancelLabel = tr("Cancelar"), danger, onClose,
}: ConfirmOptions & { onClose: (v: boolean) => void }) {
  const okRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    okRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); onClose(false); }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);

  const Icon = danger ? Trash2 : Info;
  return (
    <div className="dialog-backdrop fixed inset-0 z-[70] flex items-center justify-center bg-black/50 backdrop-blur-sm" onMouseDown={() => onClose(false)}>
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="dlg-title"
        onMouseDown={(e) => e.stopPropagation()}
        className="dialog-card glass w-[420px] p-6"
        style={{ background: "color-mix(in srgb, var(--glass-tint) 92%, transparent)" }}
      >
        <div className="flex gap-4">
          <div className={clsx(
            "flex h-10 w-10 shrink-0 items-center justify-center rounded-full border",
            danger ? "border-rose-400/30 bg-rose-500/10 text-rose-300" : "border-accent/30 bg-accent/10 text-accent",
          )}>
            <Icon className="h-[18px] w-[18px]" strokeWidth={1.75} />
          </div>
          <div className="min-w-0 flex-1 pt-0.5">
            <h3 id="dlg-title" className="text-[15px] font-medium leading-snug text-white">{title}</h3>
            {message && <p className="mt-1.5 text-[13px] leading-relaxed text-slate-400">{message}</p>}
          </div>
        </div>
        <div className="mt-6 flex justify-end gap-2">
          <button onClick={() => onClose(false)} className="h-9 rounded-lg px-4 text-sm text-slate-300 transition hover:bg-white/5 hover:text-white">
            {cancelLabel}
          </button>
          <button
            ref={okRef}
            onClick={() => onClose(true)}
            className={clsx(
              "h-9 rounded-lg border px-4 text-sm font-medium transition focus:outline-none focus-visible:ring-2",
              danger
                ? "border-rose-400/40 bg-rose-500/15 text-rose-200 hover:bg-rose-500/25 focus-visible:ring-rose-400/40"
                : "border-accent/40 bg-accent/15 text-accent hover:bg-accent/25 focus-visible:ring-accent/40",
            )}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

function ToastCard({ toast: t, onClose }: { toast: Toast; onClose: () => void }) {
  const Icon = t.kind === "success" ? CheckCircle2 : t.kind === "error" ? XCircle : t.kind === "info" ? Info : AlertTriangle;
  return (
    <div
      role="status"
      className="toast-card glass pointer-events-auto flex items-start gap-3 px-4 py-3"
      style={{ background: "color-mix(in srgb, var(--glass-tint) 90%, transparent)" }}
    >
      <Icon className={clsx(
        "mt-0.5 h-4 w-4 shrink-0",
        t.kind === "success" && "text-emerald-400",
        t.kind === "error" && "text-rose-400",
        t.kind === "info" && "text-accent",
      )} />
      <p className="flex-1 text-[13px] leading-snug text-slate-200">{t.text}</p>
      <button onClick={onClose} className="-mr-1 rounded p-0.5 text-slate-500 hover:text-slate-200">
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
