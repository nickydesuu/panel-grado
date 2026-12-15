"use client";

import { useMemo, useState } from "react";
import clsx from "clsx";
import { Check, ExternalLink, FileText, GraduationCap, ListChecks, ListTodo, Pencil, Play, Plus, RotateCcw, CalendarClock, Tag, Trash2 } from "lucide-react";
import type { GradeDTO, TaskDTO, TaskStatus, TaskTypeDTO } from "@/lib/types";
import { GradeBadge } from "./GradesView";
import { PROGRESS_STEPS, fileName, typeLabel } from "./TaskForm";
import { fmt, relativeDue } from "@/lib/format";
import { normalize } from "@/lib/subjects";
import { Panel } from "./Panel";
import { useDialogs } from "./Dialogs";
import { tr } from "@/lib/i18n";

const TABS: { key: TaskStatus; label: string }[] = [
  { key: "PENDING", label: "Pendientes" },
  { key: "IN_PROGRESS", label: "En progreso" },
  { key: "SUBMITTED", label: "Entregadas" },
];

const TYPE_ICON = { exam: GraduationCap, quiz: ListChecks, assign: FileText, event: CalendarClock } as const;

export function TaskBoard({
  tasks, now, query, onStatus, onProgress, onAdd, onEdit, onDelete, onOpenDoc, highlight, taskTypes = [], grades = [],
}: {
  tasks: TaskDTO[]; now: string; query: string;
  grades?: GradeDTO[];
  taskTypes?: TaskTypeDTO[];
  onStatus: (id: string, s: TaskStatus) => void;
  onProgress: (id: string, p: number) => void;
  onAdd: () => void;
  onEdit: (t: TaskDTO) => void;
  onDelete: (id: string) => void;
  onOpenDoc: (id: string) => void;
  highlight?: boolean;
}) {
  const { confirm } = useDialogs();
  const gradeByMoodleId = useMemo(() => new Map(grades.filter((g) => g.grade !== null).map((g) => [g.moodleId, g])), [grades]);
  const [tab, setTab] = useState<TaskStatus>("PENDING");

  const filtered = useMemo(() => {
    const q = normalize(query.trim());
    if (!q) return tasks;
    return tasks.filter((t) => normalize(`${t.title} ${t.subject?.code ?? ""}`).includes(q));
  }, [tasks, query]);

  const list = useMemo(() => {
    const items = filtered.filter((t) => t.status === tab);
    if (tab === "SUBMITTED") return items.sort((a, b) => (b.completedAt ?? b.dueAt ?? "").localeCompare(a.completedAt ?? a.dueAt ?? ""));
    return items.sort((a, b) => (a.dueAt ?? "9999").localeCompare(b.dueAt ?? "9999"));
  }, [filtered, tab]);

  return (
    <Panel
      icon={ListTodo}
      title={tr("Gestor de tareas")}
      highlight={highlight}
      bodyClassName="flex flex-col"
      right={
        <>
          {query && <span className="text-[11px] text-accent">Filtro: “{query}”</span>}
          <button
            onClick={onAdd}
            className="flex h-7 items-center gap-1.5 rounded-md border border-accent/40 bg-accent/10 px-2.5 text-xs font-medium text-accent transition hover:bg-accent/20"
          >
            <Plus className="h-3.5 w-3.5" /> {tr("Nueva tarea")}
          </button>
        </>
      }
    >
      {/* Pestañas */}
      <div className="flex shrink-0 border-b border-white/5 px-2">
        {TABS.map(({ key, label }) => {
          const count = filtered.filter((t) => t.status === key).length;
          return (
            <button
              key={key}
              onClick={() => setTab(key)}
              className={clsx(
                "relative flex h-10 flex-1 items-center justify-center gap-2 text-[12.5px] transition-colors",
                tab === key ? "text-white" : "text-slate-500 hover:text-slate-300",
              )}
            >
              {tr(label)}
              <span className={clsx("rounded-full px-1.5 text-[10px] tabular-nums", tab === key ? "bg-accent/15 text-accent" : "bg-white/5 text-slate-500")}>{count}</span>
              {tab === key && <span className="absolute inset-x-6 bottom-0 h-px bg-gradient-to-r from-transparent via-accent to-transparent" />}
            </button>
          );
        })}
      </div>

      <ul className="thin-scroll min-h-0 flex-1 divide-y divide-white/5 overflow-y-auto">
        {list.length === 0 && (
          <li className="flex h-full flex-col items-center justify-center gap-2 py-16 text-sm text-slate-500">
            <Check className="h-6 w-6 text-emerald-400/60" strokeWidth={1.5} />
            {query ? tr("Nada coincide con la búsqueda") : tr("No hay nada aquí")}
          </li>
        )}
        {list.map((t) => {
          const custom = t.type.startsWith("c:");
          const Icon = custom ? Tag : TYPE_ICON[t.type as keyof typeof TYPE_ICON] ?? FileText;
          const due = t.dueAt ? relativeDue(t.dueAt, now) : null;
          const color = t.subject?.color ?? "#64748b";
          const done = t.status === "SUBMITTED";
          return (
            <li key={t.id} className="group flex items-center gap-3 px-4 py-3 transition-colors hover:bg-white/[0.03]">
              <span className="h-9 w-[3px] shrink-0 rounded-full" style={{ background: color, boxShadow: `0 0 8px ${color}66` }} />
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/5 bg-white/[0.03]" title={typeLabel(t.type, taskTypes)}>
                <Icon className="h-4 w-4 text-slate-400" strokeWidth={1.5} />
              </div>
              <div className="min-w-0 flex-1">
                <p className={clsx("truncate text-[13px]", done ? "text-slate-400 line-through decoration-slate-600" : "text-slate-100")}>{t.title}</p>
                <div className="mt-1 flex items-center gap-2 text-[11px]">
                  {t.subject && (
                    <span className="rounded px-1.5 py-px font-medium" style={{ background: `${color}1f`, color }}>
                      {t.subject.code}
                    </span>
                  )}
                  {t.moodleId && gradeByMoodleId.get(t.moodleId) && <GradeBadge g={gradeByMoodleId.get(t.moodleId)!} small />}
                  {custom && (
                    <span className="rounded border border-white/10 px-1.5 py-px text-slate-300">{typeLabel(t.type, taskTypes)}</span>
                  )}
                  {t.dueAt && (
                    <span className="text-slate-500">{fmt(t.dueAt, { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</span>
                  )}
                </div>
                {t.status === "IN_PROGRESS" && (
                  <div className="mt-1.5 h-1 w-full max-w-[220px] overflow-hidden rounded-full bg-white/[0.06]">
                    <div
                      className="h-full rounded-full transition-[width] duration-500"
                      style={{ width: `${t.progress}%`, background: `linear-gradient(90deg, ${color}66, ${color})` }}
                    />
                  </div>
                )}
              </div>
              {t.status === "IN_PROGRESS" && (
                <select
                  value={t.progress}
                  onChange={(e) => onProgress(t.id, Number(e.target.value))}
                  title={tr("Progreso de la tarea")}
                  className="h-7 shrink-0 cursor-pointer rounded-md border border-white/10 bg-white/[0.04] px-1.5 text-[11px] tabular-nums text-slate-200 focus:border-accent/50 focus:outline-none [&>option]:bg-slate-900"
                >
                  {PROGRESS_STEPS.map((p) => (
                    <option key={p} value={p}>{p}%</option>
                  ))}
                </select>
              )}
              {due && !done && (
                <span
                  className={clsx(
                    "shrink-0 rounded-md px-2 py-0.5 text-[11px] tabular-nums",
                    due.tone === "late" && "bg-rose-500/10 text-rose-300",
                    due.tone === "soon" && "bg-amber-400/10 text-amber-300",
                    due.tone === "ok" && "bg-white/5 text-slate-400",
                  )}
                >
                  {due.label}
                </span>
              )}
              <div className="flex shrink-0 items-center gap-1">
                {t.attachment && (
                  <IconBtn title={tr("Abrir {v0}", { v0: fileName(t.attachment) })} onClick={() => onOpenDoc(t.id)} className="text-sky-300 hover:bg-sky-400/10">
                    <FileText className="h-3.5 w-3.5" />
                  </IconBtn>
                )}
                {t.url && (
                  <a href={t.url} target="_blank" rel="noreferrer" title={/moodle/i.test(t.url) ? tr("Abrir en Moodle") : tr("Abrir enlace: {url}", { url: t.url })} className="flex h-7 w-7 items-center justify-center rounded-md text-slate-500 transition hover:bg-white/5 hover:text-accent">
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                )}
                {t.status === "PENDING" && (
                  <IconBtn title={tr("Empezar (en progreso)")} onClick={() => onStatus(t.id, "IN_PROGRESS")} className="hover:text-accent2">
                    <Play className="h-3.5 w-3.5" />
                  </IconBtn>
                )}
                {!done ? (
                  <IconBtn title={tr("Marcar como entregada")} onClick={() => onStatus(t.id, "SUBMITTED")} className="border border-emerald-400/30 text-emerald-300 hover:bg-emerald-400/15">
                    <Check className="h-3.5 w-3.5" />
                  </IconBtn>
                ) : (
                  <IconBtn title={tr("Volver a pendiente")} onClick={() => onStatus(t.id, "PENDING")} className="hover:text-amber-300">
                    <RotateCcw className="h-3.5 w-3.5" />
                  </IconBtn>
                )}
                <IconBtn title={tr("Editar tarea")} onClick={() => onEdit(t)} className="opacity-0 hover:text-accent group-hover:opacity-100">
                  <Pencil className="h-3.5 w-3.5" />
                </IconBtn>
                <IconBtn
                  title={tr("Borrar tarea")}
                  onClick={async () => {
                    const ok = await confirm({
                      title: tr("¿Borrar \"{title}\"?", { title: t.title }),
                      message: t.source === "MANUAL"
                        ? tr("La tarea se eliminará del panel.")
                        : tr("Se quitará del panel y no volverá a aparecer al sincronizar con Moodle."),
                      confirmLabel: tr("Borrar"),
                      danger: true,
                    });
                    if (ok) onDelete(t.id);
                  }}
                  className="opacity-0 hover:text-rose-300 group-hover:opacity-100"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </IconBtn>
              </div>
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}

function IconBtn({ children, className, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button {...props} className={clsx("flex h-7 w-7 items-center justify-center rounded-md text-slate-500 transition hover:bg-white/5", className)}>
      {children}
    </button>
  );
}
