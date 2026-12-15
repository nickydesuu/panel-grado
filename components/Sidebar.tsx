"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import clsx from "clsx";
import {
  Award, Bell, CalendarDays, Clock3, Cloud, CheckCircle2, ClipboardList, GraduationCap, LayoutDashboard, NotebookPen,
  LogOut, RefreshCw, School, Settings, TriangleAlert, Rss,
} from "lucide-react";
import type { DashboardData, SyncLogDTO, TaskDTO } from "@/lib/types";
import { timeAgo } from "@/lib/format";
import { currentLocale, tr } from "@/lib/i18n";
import { Avatar } from "./Avatar";
import { ConnectionIcon } from "./ConnectionIcon";

export type NavKey = "dashboard" | "calendario" | "clases" | "apuntes" | "notas" | "avisos" | "ajustes";

const NAV: { key: NavKey; label: string; icon: typeof LayoutDashboard }[] = [
  { key: "dashboard", label: "Dashboard", icon: LayoutDashboard },
  { key: "calendario", label: "Calendario", icon: CalendarDays },
  { key: "clases", label: "Clases", icon: Clock3 },
  { key: "apuntes", label: "Apuntes", icon: NotebookPen },
  { key: "notas", label: "Notas", icon: Award },
  { key: "avisos", label: "Notificaciones", icon: Bell },
  { key: "ajustes", label: "Ajustes", icon: Settings },
];

export function Sidebar({
  data,
  tasks,
  subjectCount,
  active,
  onNavigate,
  unread = 0,
}: {
  data: DashboardData;
  tasks: TaskDTO[];
  subjectCount: number;
  active: NavKey;
  onNavigate: (k: NavKey) => void;
  unread?: number;
}) {
  const router = useRouter();
  const [syncing, setSyncing] = useState(false);
  const [, startTransition] = useTransition();

  async function syncNow() {
    setSyncing(true);
    try {
      await fetch("/api/sync", { method: "POST" });
    } finally {
      setSyncing(false);
      startTransition(() => router.refresh());
    }
  }

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" }).catch(() => null);
    window.location.assign("/login"); // recarga completa: fuera el tema y el fondo de este usuario
  }

  const exams = tasks.filter((t) => t.type === "exam" && t.status !== "SUBMITTED").length;
  const open = tasks.filter((t) => t.status !== "SUBMITTED").length;

  return (
    <aside className="glass flex w-[240px] shrink-0 flex-col">
      {/* Perfil */}
      <div className="flex flex-col items-center border-b border-white/5 px-5 pb-5 pt-6">
        <div className="relative">
          <div className="absolute -inset-1 rounded-full bg-gradient-to-tr from-accent/60 to-accent2/60 blur-md" />
          <Avatar name={data.user.displayName} src={data.user.avatar} className="relative h-16 w-16 text-2xl" />
        </div>
        <p className="mt-3 max-w-full truncate text-[15px] font-normal text-white">{data.user.displayName}</p>
        {data.user.course && <p className="max-w-full truncate text-[11px] tracking-wide text-slate-400">{data.user.course}</p>}
        <div className="mt-4 grid w-full grid-cols-3 divide-x divide-white/5 text-center">
          <Stat icon={ClipboardList} value={open} label={tr("Abiertas")} />
          <Stat icon={School} value={subjectCount} label={tr("Módulos")} />
          <Stat icon={GraduationCap} value={exams} label={tr("Exámenes")} />
        </div>
      </div>

      {/* Navegación */}
      <nav className="flex flex-col gap-0.5 p-3">
        {NAV.map(({ key, label, icon: Icon }) => (
          <button
            key={key}
            onClick={() => onNavigate(key)}
            className={clsx(
              "group relative flex h-10 items-center gap-3 rounded-lg px-3 text-[13px] transition-colors",
              active === key ? "bg-white/[0.07] text-white" : "text-slate-400 hover:bg-white/[0.04] hover:text-slate-200",
            )}
          >
            {active === key && <span className="absolute left-0 top-2 h-6 w-0.5 rounded-full bg-accent shadow-[0_0_8px] shadow-accent" />}
            <Icon className="h-4 w-4" strokeWidth={1.5} />
            {tr(label)}
            {key === "avisos" && unread > 0 && (
              <span className="ml-auto rounded-full bg-accent/20 px-1.5 py-px text-[10px] font-medium text-accent">{unread > 99 ? "99+" : unread}</span>
            )}
          </button>
        ))}
      </nav>

      {/* Estado de sincronización */}
      <div className={"mx-3 mb-3 mt-auto rounded-xl border border-white/5 bg-white/[0.03] p-3"}>
        <p className="mb-1 flex items-center text-[10px] font-medium uppercase tracking-[0.14em] text-slate-500">{tr("Sincronización")}<ConnectionIcon className="ml-auto" /></p>
        <p className="mb-2 text-[10.5px] leading-snug text-slate-500">
          {data.config.autoSync ? (
            <>
              <span className="text-emerald-300/90">{tr("Automática {cada}", { cada: syncEveryLabel(data.config.syncEveryMin) })}</span>
              {data.config.createFrom && <> · {tr("nuevas desde el {fecha}", { fecha: new Date(data.config.createFrom).toLocaleDateString(currentLocale()) })}</>}
            </>
          ) : (
            tr("Solo manual (botón)")
          )}
        </p>
        <SyncRow
          icon={Rss}
          label={tr("Calendario")}
          log={data.lastSync.find((l) => l.source === "ICAL")}
          configured={data.config.hasCalendar}
          missing={tr("Sin configurar (Ajustes)")}
          now={data.now}
        />
        <SyncRow
          icon={School}
          label={tr("Moodle")}
          log={data.lastSync.find((l) => l.source === "MOODLE")}
          configured={data.config.hasMoodleCreds}
          missing={tr("Sin configurar (Ajustes)")}
          now={data.now}
        />
        {data.cloud && (
          <div className="mt-2 flex items-center gap-2.5" title={data.cloud.lastError ?? undefined}>
            <Cloud className="h-3.5 w-3.5 shrink-0 text-slate-500" />
            <div className="min-w-0 flex-1">
              <span className="text-xs text-slate-300">{tr("Nube")}</span>
              <p className={clsx("truncate text-[10.5px]", data.cloud.lastError ? "text-amber-300/80" : "text-slate-500")}>
                {!data.cloud.linked ? tr("Solo en este PC (Ajustes)")
                  : data.cloud.lastError ? tr(data.cloud.lastError)
                  : data.cloud.lastSyncAt ? tr("Sincronizada {cuando}", { cuando: timeAgo(data.cloud.lastSyncAt, data.now) })
                  : tr("Pendiente")}
              </p>
            </div>
            <CheckCircle2 className={clsx("h-3.5 w-3.5 shrink-0", data.cloud.linked && !data.cloud.lastError ? "text-emerald-400/80" : "text-slate-600")} />
          </div>
        )}
        <button
          onClick={syncNow}
          disabled={syncing}
          className="mt-3 flex h-9 w-full items-center justify-center gap-2 rounded-lg border border-accent/30 bg-accent/10 text-xs font-medium text-accent transition hover:bg-accent/20 disabled:opacity-60"
        >
          <RefreshCw className={clsx("h-3.5 w-3.5", syncing && "animate-spin")} />
          {syncing ? tr("Sincronizando…") : tr("Sincronizar ahora")}
        </button>
        <button
          onClick={logout}
          className="mt-2 flex h-8 w-full items-center justify-center gap-2 rounded-lg text-[11.5px] text-slate-500 transition hover:bg-white/5 hover:text-slate-200"
        >
          <LogOut className="h-3.5 w-3.5" /> {tr("Cerrar sesión ({usuario})", { usuario: data.user.username })}
        </button>
      </div>
    </aside>
  );
}

function syncEveryLabel(min: number): string {
  if (min >= 1440) return tr("una vez al día");
  if (min >= 60) return min === 60 ? tr("cada hora") : tr("cada {n} horas", { n: min / 60 });
  return tr("cada {n} min", { n: min });
}

function Stat({ icon: Icon, value, label }: { icon: typeof LayoutDashboard; value: number; label: string }) {
  return (
    <div className="flex flex-col items-center gap-0.5">
      <Icon className="h-3.5 w-3.5 text-slate-500" strokeWidth={1.5} />
      <span className="text-lg font-light leading-tight text-white">{value}</span>
      <span className="text-[10px] text-slate-500">{label}</span>
    </div>
  );
}

function SyncRow({
  icon: Icon, label, log, configured, missing, now,
}: {
  icon: typeof LayoutDashboard; label: string; log?: SyncLogDTO; configured: boolean; missing: string; now: string;
}) {
  const ok = log?.status === "SUCCESS";
  const err = log?.status === "ERROR";
  return (
    <div className="flex items-start gap-2 py-1.5" title={log?.message ?? undefined}>
      <Icon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-500" strokeWidth={1.5} />
      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between">
          <span className="text-xs text-slate-300">{label}</span>
          {ok && <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />}
          {err && <TriangleAlert className="h-3.5 w-3.5 text-rose-400" />}
          {!log && <span className="h-2 w-2 rounded-full bg-slate-600" />}
        </div>
        <p className={clsx("truncate text-[10.5px]", err ? "text-rose-300/80" : "text-slate-500")}>
          {!configured ? missing : log ? (err ? tr(log.message ?? "") : `${timeAgo(log.finishedAt ?? log.startedAt, now)} · +${log.created} ~${log.updated}`) : tr("Nunca sincronizado")}
        </p>
      </div>
    </div>
  );
}
