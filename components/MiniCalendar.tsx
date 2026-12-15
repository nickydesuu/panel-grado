"use client";

import { useMemo, useState } from "react";
import clsx from "clsx";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import type { TaskDTO } from "@/lib/types";
import { addDaysKey, dayKey, fmt, weekStartKey } from "@/lib/format";
import { Panel } from "./Panel";
import { tr } from "@/lib/i18n";

const WEEKDAYS = ["L", "M", "X", "J", "V", "S", "D"];

/** Mini calendario mensual con puntos de color en los días con entregas. */
export function MiniCalendar({ tasks, now, highlight }: { tasks: TaskDTO[]; now: string; highlight?: boolean }) {
  const today = dayKey(now);
  const [month, setMonth] = useState(today.slice(0, 7)); // "2026-12"
  const [selected, setSelected] = useState<string | null>(today);

  const byDay = useMemo(() => {
    const m = new Map<string, TaskDTO[]>();
    for (const t of tasks) {
      if (!t.dueAt) continue;
      const k = dayKey(t.dueAt);
      m.set(k, [...(m.get(k) ?? []), t]);
    }
    return m;
  }, [tasks]);

  const days = useMemo(() => {
    const first = `${month}-01`;
    const start = weekStartKey(`${first}T12:00:00Z`);
    return Array.from({ length: 42 }, (_, i) => addDaysKey(start, i));
  }, [month]);

  const shift = (n: number) => {
    const [y, m] = month.split("-").map(Number);
    const d = new Date(Date.UTC(y, m - 1 + n, 1));
    setMonth(d.toISOString().slice(0, 7));
  };

  const selectedTasks = selected ? byDay.get(selected) ?? [] : [];

  return (
    <Panel
      icon={CalendarDays}
      title={tr("Calendario")}
      highlight={highlight}
      className="shrink-0"
      bodyClassName="px-4 pb-3 pt-2"
      right={
        <div className="flex items-center gap-1">
          <button onClick={() => shift(-1)} className="rounded p-1 text-slate-500 hover:bg-white/5 hover:text-slate-200"><ChevronLeft className="h-4 w-4" /></button>
          <span className="w-28 text-center text-xs capitalize text-slate-300">{fmt(`${month}-15T12:00:00Z`, { month: "long", year: "numeric" })}</span>
          <button onClick={() => shift(1)} className="rounded p-1 text-slate-500 hover:bg-white/5 hover:text-slate-200"><ChevronRight className="h-4 w-4" /></button>
        </div>
      }
    >
      <div className="grid grid-cols-7 text-center text-[10px] font-medium uppercase tracking-wider text-slate-500">
        {WEEKDAYS.map((d, i) => <span key={i} className="py-1">{tr(["L", "M", "X", "J", "V", "S", "D"][i])}</span>)}
      </div>
      <div className="grid grid-cols-7 gap-y-0.5">
        {days.map((d) => {
          const inMonth = d.startsWith(month);
          const items = byDay.get(d) ?? [];
          const isToday = d === today;
          const isSel = d === selected;
          return (
            <button
              key={d}
              onClick={() => setSelected(d)}
              className={clsx(
                "relative mx-auto flex h-9 w-9 flex-col items-center justify-center rounded-lg text-[12px] font-light transition",
                inMonth ? "text-slate-200" : "text-slate-600",
                isSel && "bg-white/[0.08]",
                !isSel && "hover:bg-white/[0.04]",
                isToday && "ring-1 ring-accent/70 text-accent",
              )}
            >
              {Number(d.slice(8))}
              <span className="absolute bottom-1 flex gap-0.5">
                {items.slice(0, 3).map((t) => (
                  <span
                    key={t.id}
                    className={clsx("h-1 w-1 rounded-full", t.status === "SUBMITTED" && "opacity-40")}
                    style={{ background: t.subject?.color ?? "#94a3b8", boxShadow: `0 0 4px ${t.subject?.color ?? "#94a3b8"}` }}
                  />
                ))}
              </span>
            </button>
          );
        })}
      </div>
      <div className="mt-2 h-[52px] overflow-hidden border-t border-white/5 pt-2">
        {selectedTasks.length === 0 ? (
          <p className="text-[11px] text-slate-500">{selected ? `${fmt(`${selected}T12:00:00Z`, { weekday: "long", day: "numeric", month: "long" })} · ${tr("sin entregas")}` : ""}</p>
        ) : (
          <ul className="thin-scroll h-full space-y-1 overflow-y-auto pr-1">
            {selectedTasks.map((t) => (
              <li key={t.id} className="flex items-center gap-2 text-[11.5px]">
                <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: t.subject?.color ?? "#94a3b8" }} />
                <span className={clsx("truncate", t.status === "SUBMITTED" ? "text-slate-500 line-through" : "text-slate-300")}>{t.title}</span>
                <span className="ml-auto shrink-0 text-slate-500">{fmt(t.dueAt!, { hour: "2-digit", minute: "2-digit" })}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Panel>
  );
}
