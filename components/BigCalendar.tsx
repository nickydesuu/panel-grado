"use client";

import { useMemo, useState } from "react";
import clsx from "clsx";
import { CalendarDays, Check, ChevronLeft, ChevronRight, FileText, Pencil, Plus } from "lucide-react";
import type { SubjectDTO, TaskDTO } from "@/lib/types";
import { addDaysKey, dayKey, fmt, weekStartKey } from "@/lib/format";
import { normalize } from "@/lib/subjects";
import { Panel } from "./Panel";
import { tr } from "@/lib/i18n";

const WEEKDAYS = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"];
const MAX_CHIPS = 4;
const STATUS_LABEL = { PENDING: "Pendiente", IN_PROGRESS: "En progreso", SUBMITTED: "Entregada" } as const;

/** Calendario mensual a pantalla completa con las tareas dentro de cada día. */
export function BigCalendar({
  tasks, subjects, now, query, onEdit, onNew, onOpenDoc,
}: {
  tasks: TaskDTO[];
  subjects: SubjectDTO[];
  now: string;
  query: string;
  onEdit: (t: TaskDTO) => void;
  onNew: (day: string) => void;
  onOpenDoc: (id: string) => void;
}) {
  const today = dayKey(now);
  const [month, setMonth] = useState(today.slice(0, 7));
  const [selected, setSelected] = useState(today);

  const byDay = useMemo(() => {
    const q = normalize(query.trim());
    const m = new Map<string, TaskDTO[]>();
    for (const t of tasks) {
      if (!t.dueAt) continue;
      if (q && !normalize(`${t.title} ${t.subject?.code ?? ""}`).includes(q)) continue;
      const k = dayKey(t.dueAt);
      m.set(k, [...(m.get(k) ?? []), t]);
    }
    for (const list of m.values()) list.sort((a, b) => a.dueAt!.localeCompare(b.dueAt!));
    return m;
  }, [tasks, query]);

  const days = useMemo(() => {
    const start = weekStartKey(`${month}-01T12:00:00Z`);
    return Array.from({ length: 42 }, (_, i) => addDaysKey(start, i));
  }, [month]);

  const shift = (n: number) => {
    const [y, m] = month.split("-").map(Number);
    setMonth(new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7));
  };
  const goToday = () => {
    setMonth(today.slice(0, 7));
    setSelected(today);
  };

  const monthTasks = tasks.filter((t) => t.dueAt && dayKey(t.dueAt).startsWith(month));
  const selectedTasks = byDay.get(selected) ?? [];

  return (
    <div className="flex min-h-0 flex-1 gap-3">
      <Panel
        icon={CalendarDays}
        title={tr("Calendario")}
        className="flex-1"
        bodyClassName="flex flex-col p-4 pt-3"
        right={
          <div className="flex items-center gap-3">
            <span className="hidden whitespace-nowrap text-[11px] text-slate-500 xl:inline">
              {tr("{n} entregas · {m} hechas", { n: monthTasks.length, m: monthTasks.filter((t) => t.status === "SUBMITTED").length })}
            </span>
            <button onClick={goToday} className="h-7 rounded-md border border-white/10 bg-white/[0.04] px-2.5 text-xs text-slate-300 hover:text-white">{tr("Hoy")}</button>
            <div className="flex items-center gap-1">
              <button onClick={() => shift(-1)} className="rounded p-1 text-slate-400 hover:bg-white/5 hover:text-white"><ChevronLeft className="h-4 w-4" /></button>
              <span className="w-40 text-center text-sm font-light text-white first-letter:uppercase">{fmt(`${month}-15T12:00:00Z`, { month: "long", year: "numeric" })}</span>
              <button onClick={() => shift(1)} className="rounded p-1 text-slate-400 hover:bg-white/5 hover:text-white"><ChevronRight className="h-4 w-4" /></button>
            </div>
          </div>
        }
      >
        <div className="grid shrink-0 grid-cols-7 pb-2 text-[11px] font-medium uppercase tracking-wider text-slate-500">
          {WEEKDAYS.map((d) => <span key={d} className="truncate px-2"><span className="xl:hidden">{tr(d).slice(0, 3)}</span><span className="hidden xl:inline">{tr(d)}</span></span>)}
        </div>
        <div className="grid min-h-0 flex-1 grid-cols-7 grid-rows-6 gap-1.5">
          {days.map((d, i) => {
            const items = byDay.get(d) ?? [];
            const inMonth = d.startsWith(month);
            const isToday = d === today;
            const isSel = d === selected;
            const weekend = i % 7 >= 5;
            return (
              <div
                key={d}
                onClick={() => setSelected(d)}
                onDoubleClick={() => onNew(d)}
                className={clsx(
                  "group relative flex min-h-0 cursor-pointer flex-col overflow-hidden rounded-lg border p-1.5 transition-colors",
                  isSel ? "border-accent/50 bg-white/[0.06]" : "border-white/5 hover:bg-white/[0.035]",
                  inMonth ? (weekend ? "bg-white/[0.01]" : "bg-white/[0.025]") : "opacity-40",
                )}
              >
                <div className="mb-1 flex items-center">
                  <span
                    className={clsx(
                      "flex h-6 min-w-6 items-center justify-center rounded-full px-1 text-xs tabular-nums",
                      isToday ? "bg-accent font-medium text-slate-950" : "text-slate-300",
                    )}
                  >
                    {Number(d.slice(8))}
                  </span>
                  <button
                    title={tr("Nueva tarea este día")}
                    onClick={(e) => { e.stopPropagation(); onNew(d); }}
                    className="ml-auto rounded p-0.5 text-slate-500 opacity-0 transition hover:bg-white/10 hover:text-accent group-hover:opacity-100"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>
                <div className="flex min-h-0 flex-col gap-0.5">
                  {items.slice(0, MAX_CHIPS).map((t) => <Chip key={t.id} task={t} now={now} onClick={() => onEdit(t)} />)}
                  {items.length > MAX_CHIPS && (
                    <span className="px-1 text-[10.5px] text-slate-400">+{items.length - MAX_CHIPS} más</span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
        <div className="mt-2 flex shrink-0 flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-400">
          {subjects.map((s) => (
            <span key={s.id} className="flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full" style={{ background: s.color }} />
              {s.code}
            </span>
          ))}
          <span className="ml-auto text-slate-500">{tr("Doble clic en un día para añadir una tarea · clic en una tarea para editarla")}</span>
        </div>
      </Panel>

      {/* Detalle del día seleccionado */}
      <Panel icon={CalendarDays} title={tr("Día seleccionado")} className="w-[320px] shrink-0" bodyClassName="thin-scroll flex flex-col overflow-y-auto p-4">
        <p className="text-lg font-light text-white first-letter:uppercase">{fmt(`${selected}T12:00:00Z`, { weekday: "long", day: "numeric", month: "long" })}</p>
        <p className="mb-4 text-xs text-slate-500">
          {selectedTasks.length ? tr(selectedTasks.length === 1 ? "{n} entrega" : "{n} entregas", { n: selectedTasks.length }) : tr("Sin entregas")}
        </p>
        <ul className="space-y-2">
          {selectedTasks.map((t) => {
            const color = t.subject?.color ?? "#64748b";
            return (
              <li key={t.id} className="rounded-lg border border-white/5 bg-white/[0.03] p-3">
                <div className="flex items-start gap-2">
                  <span className="mt-1 h-2 w-2 shrink-0 rounded-full" style={{ background: color, boxShadow: `0 0 6px ${color}` }} />
                  <p className={clsx("flex-1 text-[13px] leading-snug", t.status === "SUBMITTED" ? "text-slate-400 line-through" : "text-slate-100")}>{t.title}</p>
                </div>
                <div className="mt-2 flex items-center gap-2 text-[11px] text-slate-400">
                  {t.subject && <span className="rounded px-1.5 py-px" style={{ background: `${color}1f`, color }}>{t.subject.code}</span>}
                  <span>{fmt(t.dueAt!, { hour: "2-digit", minute: "2-digit" })}</span>
                  <span className="ml-auto">{tr(STATUS_LABEL[t.status])}{t.status === "IN_PROGRESS" ? ` · ${t.progress}%` : ""}</span>
                </div>
                <div className="mt-2 flex gap-1.5">
                  <button onClick={() => onEdit(t)} className="flex h-7 items-center gap-1.5 rounded-md border border-white/10 px-2 text-[11px] text-slate-300 hover:text-white">
                    <Pencil className="h-3 w-3" /> {tr("Editar")}
                  </button>
                  {t.attachment && (
                    <button onClick={() => onOpenDoc(t.id)} className="flex h-7 items-center gap-1.5 rounded-md border border-sky-400/30 px-2 text-[11px] text-sky-300 hover:bg-sky-400/10">
                      <FileText className="h-3 w-3" /> {tr("Documento")}
                    </button>
                  )}
                  {t.url && (
                    <a href={t.url} target="_blank" rel="noreferrer" className="flex h-7 items-center rounded-md border border-white/10 px-2 text-[11px] text-slate-300 hover:text-accent">{/moodle/i.test(t.url) ? tr("Moodle") : tr("Enlace")}</a>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
        <button
          onClick={() => onNew(selected)}
          className="mt-4 flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-accent/40 bg-accent/10 text-xs font-medium text-accent hover:bg-accent/20"
        >
          <Plus className="h-3.5 w-3.5" /> {tr("Nueva tarea este día")}
        </button>
      </Panel>
    </div>
  );
}

function Chip({ task: t, now, onClick }: { task: TaskDTO; now: string; onClick: () => void }) {
  const color = t.subject?.color ?? "#64748b";
  const done = t.status === "SUBMITTED";
  const late = !done && t.dueAt! < now;
  return (
    <button
      onClick={(e) => { e.stopPropagation(); onClick(); }}
      title={`${t.subject?.code ?? ""} · ${t.title}`}
      className={clsx(
        "flex w-full min-w-0 items-center gap-1.5 rounded px-1.5 py-[3px] text-left text-[11px] transition hover:brightness-125",
        late && "ring-1 ring-rose-400/40",
      )}
      style={{ background: `${color}${done ? "12" : "24"}` }}
    >
      <span className="h-3 w-[3px] shrink-0 rounded-full" style={{ background: color }} />
      {done && <Check className="h-3 w-3 shrink-0 text-emerald-300" />}
      <span className={clsx("truncate", done ? "text-slate-500 line-through" : "text-slate-100")}>{t.title}</span>
    </button>
  );
}
