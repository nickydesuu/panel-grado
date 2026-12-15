"use client";

import { useMemo, useState } from "react";
import clsx from "clsx";
import { Award, Bell, CalendarClock, CheckCheck, CheckCircle2, ExternalLink, ListChecks, PlusCircle, Trash2 } from "lucide-react";
import type { NotificationDTO } from "@/lib/types";
import { fmt, timeAgo } from "@/lib/format";
import { normalize } from "@/lib/subjects";
import { tr } from "@/lib/i18n";
import { Panel } from "./Panel";

type Filter = "all" | "unread" | "grade" | "new" | "moodle";

const FILTERS: { key: Filter; label: string }[] = [
  { key: "all", label: "Todas" },
  { key: "unread", label: "Sin leer" },
  { key: "grade", label: "Notas" },
  { key: "new", label: "Entregas nuevas" },
  { key: "moodle", label: "De Moodle" },
];

const KIND: Record<string, { icon: typeof Bell; label: string; color: string }> = {
  grade: { icon: Award, label: "Nota nueva", color: "text-emerald-300" },
  new: { icon: PlusCircle, label: "Entrega nueva", color: "text-accent" },
  submitted: { icon: CheckCircle2, label: "Marcada como entregada", color: "text-sky-300" },
  due: { icon: CalendarClock, label: "Vencimiento", color: "text-amber-300" },
  quiz: { icon: ListChecks, label: "Cuestionario", color: "text-violet-300" },
  other: { icon: Bell, label: "Aviso", color: "text-slate-300" },
};

/**
 * Apartado "Notificaciones": avisos de la campana de Moodle + los del panel (entregas nuevas,
 * notas nuevas…). Leerlas aquí no las marca como leídas en Moodle.
 */
export function NotificationsView({
  items, setItems, now, query,
}: {
  items: NotificationDTO[];
  setItems: (fn: (n: NotificationDTO[]) => NotificationDTO[]) => void;
  now: string;
  query: string;
}) {
  const [filter, setFilter] = useState<Filter>("all");

  const list = useMemo(() => {
    const q = normalize(query.trim());
    return items.filter((n) => {
      if (filter === "unread" && n.read) return false;
      if (filter === "grade" && n.kind !== "grade") return false;
      if (filter === "new" && n.kind !== "new") return false;
      if (filter === "moodle" && n.source !== "MOODLE") return false;
      if (q && !normalize(`${n.title} ${n.body ?? ""}`).includes(q)) return false;
      return true;
    });
  }, [items, filter, query]);

  const unread = items.filter((n) => !n.read).length;

  async function markRead(ids: string[] | "all") {
    setItems((ns) => ns.map((n) => (ids === "all" || ids.includes(n.id) ? { ...n, read: true } : n)));
    await fetch("/api/notifications", { method: "PATCH", body: JSON.stringify(ids === "all" ? { all: true } : { ids }) }).catch(() => null);
  }

  async function clearRead() {
    setItems((ns) => ns.filter((n) => !n.read));
    await fetch("/api/notifications", { method: "DELETE" }).catch(() => null);
  }

  return (
    <Panel
      icon={Bell}
      title={tr("Notificaciones")}
      className="flex-1"
      bodyClassName="thin-scroll overflow-y-auto"
      right={
        <div className="flex items-center gap-1.5">
          <button onClick={() => markRead("all")} disabled={!unread} className="flex h-7 items-center gap-1.5 rounded-md border border-white/10 px-2 text-[11px] text-slate-300 transition hover:text-white disabled:opacity-40">
            <CheckCheck className="h-3.5 w-3.5" /> {tr("Marcar todo como leído")}
          </button>
          <button onClick={clearRead} disabled={!items.some((n) => n.read)} title={tr("Borrar las ya leídas")} className="flex h-7 w-7 items-center justify-center rounded-md text-slate-500 transition hover:bg-white/5 hover:text-rose-300 disabled:opacity-40">
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      }
    >
      <div className="sticky top-0 z-10 flex flex-wrap gap-1.5 border-b border-white/5 bg-[color-mix(in_srgb,var(--glass-tint)_85%,transparent)] px-4 py-3 backdrop-blur">
        {FILTERS.map((f) => (
          <button
            key={f.key}
            onClick={() => setFilter(f.key)}
            className={clsx(
              "flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] transition",
              filter === f.key ? "border-accent/50 bg-accent/10 text-white" : "border-white/10 text-slate-400 hover:text-slate-200",
            )}
          >
            {tr(f.label)}
            {f.key === "unread" && unread > 0 && <span className="rounded-full bg-accent/20 px-1.5 text-[10px] text-accent">{unread}</span>}
          </button>
        ))}
      </div>

      {list.length === 0 ? (
        <div className="flex h-60 flex-col items-center justify-center gap-2 px-6 text-center text-[13px] text-slate-500">
          <Bell className="h-6 w-6 text-slate-600" strokeWidth={1.5} />
          {items.length ? tr("Nada coincide con los filtros") : tr("No hay notificaciones. Aparecen al sincronizar con Moodle.")}
        </div>
      ) : (
        <ul className="divide-y divide-white/5">
          {list.map((n) => {
            const k = KIND[n.kind] ?? KIND.other;
            const Icon = k.icon;
            return (
              <li
                key={n.id}
                onClick={() => !n.read && markRead([n.id])}
                className={clsx("group flex cursor-default gap-3 px-4 py-3 transition-colors hover:bg-white/[0.03]", !n.read && "bg-accent/[0.04]")}
              >
                <span className={clsx("mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/5 bg-white/[0.03]", k.color)}>
                  <Icon className="h-4 w-4" strokeWidth={1.5} />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 text-[11px] text-slate-500">
                    <span className={k.color}>{tr(k.label)}</span>
                    <span>·</span>
                    <span>{n.source === "MOODLE" ? "Moodle" : tr("Panel")}</span>
                    <span className="ml-auto" title={fmt(n.createdAt, { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })}>{timeAgo(n.createdAt, now)}</span>
                    {!n.read && <span className="h-2 w-2 rounded-full bg-accent shadow-[0_0_6px] shadow-accent" title={tr("Sin leer")} />}
                  </div>
                  <p className={clsx("mt-0.5 text-[13px] leading-snug", n.read ? "text-slate-300" : "text-white")}>{n.title}</p>
                  {n.body && <p className="mt-0.5 line-clamp-2 text-[12px] text-slate-500">{n.body}</p>}
                </div>
                {n.url && (
                  <a href={n.url} target="_blank" rel="noreferrer" onClick={(e) => { e.stopPropagation(); if (!n.read) void markRead([n.id]); }} title={tr("Abrir en Moodle")}
                    className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-slate-500 hover:bg-white/5 hover:text-accent">
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}
