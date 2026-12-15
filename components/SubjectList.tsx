"use client";

import { BookOpen } from "lucide-react";
import type { SubjectDTO, TaskDTO } from "@/lib/types";
import { relativeDue } from "@/lib/format";
import { Panel } from "./Panel";
import { tr } from "@/lib/i18n";

/** Listado de asignaturas con su barra de progreso individual. */
export function SubjectList({
  subjects, tasks, now, className, highlight, onAddSubjects,
}: {
  subjects: SubjectDTO[]; tasks: TaskDTO[]; now: string; className?: string; highlight?: boolean; onAddSubjects?: () => void;
}) {
  return (
    <Panel icon={BookOpen} title={tr("Asignaturas")} className={className} highlight={highlight} bodyClassName="thin-scroll overflow-y-auto px-4 py-2"
      right={<span className="text-[11px] text-slate-500">{tr(subjects.length === 1 ? "{n} módulo" : "{n} módulos", { n: subjects.length })}</span>}>
      {subjects.length === 0 && (
        <div className="flex h-full flex-col items-center justify-center gap-3 px-4 text-center">
          <p className="text-[12.5px] text-slate-400">
            {tr("Aún no tienes asignaturas. Sin ellas no se importa ninguna tarea de Moodle ni del calendario.")}
          </p>
          {onAddSubjects && (
            <button
              onClick={onAddSubjects}
              className="rounded-lg border border-accent/40 bg-accent/10 px-3 py-1.5 text-[12px] text-accent transition hover:bg-accent/20"
            >
              {tr("Añadir mis asignaturas")}
            </button>
          )}
        </div>
      )}
      <ul className="space-y-2.5">
        {subjects.map((s) => {
          const pct = s.total ? Math.round((s.done / s.total) * 100) : 0;
          const next = tasks
            .filter((t) => t.subject?.id === s.id && t.status !== "SUBMITTED" && t.dueAt && t.dueAt >= now)
            .sort((a, b) => a.dueAt!.localeCompare(b.dueAt!))[0];
          return (
            <li key={s.id} title={s.name}>
              <div className="flex items-baseline gap-2 text-[12px]">
                <span className="h-2 w-2 shrink-0 translate-y-[-1px] rounded-full" style={{ background: s.color, boxShadow: `0 0 6px ${s.color}` }} />
                <span className="truncate text-slate-200">{s.code}</span>
                <span className="ml-auto shrink-0 text-[10.5px] text-slate-500">
                  {next ? relativeDue(next.dueAt!, now).label : s.total ? tr("Al día") : tr("Sin tareas")}
                </span>
                <span className="w-14 shrink-0 text-right font-light tabular-nums text-slate-400">
                  {s.done}/{s.total}
                </span>
              </div>
              <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-white/[0.06]">
                <div
                  className="h-full rounded-full transition-[width] duration-700"
                  style={{ width: `${pct}%`, background: `linear-gradient(90deg, ${s.color}55, ${s.color})`, boxShadow: `0 0 8px ${s.color}88` }}
                />
              </div>
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}
