"use client";

import { useMemo } from "react";
import { Area, AreaChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Activity } from "lucide-react";
import type { TaskDTO } from "@/lib/types";
import { addDaysKey, fmt, weekStartKey } from "@/lib/format";
import { Panel } from "./Panel";
import { useTheme } from "./ThemeProvider";
import { tr } from "@/lib/i18n";

const WEEKS_BEFORE = 6;
const WEEKS_AFTER = 5;

/** Carga de entregas por semana (curvas suaves). */
export function WorkloadChart({ tasks, now, className, highlight }: { tasks: TaskDTO[]; now: string; className?: string; highlight?: boolean }) {
  const { theme: { accent, accent2 } } = useTheme();
  const { data, current } = useMemo(() => {
    const current = weekStartKey(now);
    const weeks = Array.from({ length: WEEKS_BEFORE + WEEKS_AFTER + 1 }, (_, i) => addDaysKey(current, (i - WEEKS_BEFORE) * 7));
    const data = weeks.map((w) => {
      const inWeek = tasks.filter((t) => t.dueAt && weekStartKey(t.dueAt) === w);
      return {
        week: w,
        label: fmt(`${w}T12:00:00Z`, { day: "numeric", month: "short" }).replace(".", ""),
        entregas: inWeek.length,
        hechas: inWeek.filter((t) => t.status === "SUBMITTED").length,
      };
    });
    return { data, current };
  }, [tasks, now]);

  const total = data.reduce((a, d) => a + d.entregas, 0);
  const currentLabel = data.find((d) => d.week === current)?.label;

  return (
    <Panel
      icon={Activity}
      title={tr("Carga de entregas por semana")}
      className={className}
      highlight={highlight}
      bodyClassName="flex flex-col px-2 pb-2 pt-3"
      right={
        <div className="flex items-center gap-3 text-[11px] text-slate-400">
          <Legend color={accent} label={tr("Entregas")} />
          <Legend color={accent2} label={tr("Hechas")} />
          <span className="rounded-md bg-white/5 px-2 py-0.5 font-light text-slate-200">{total}</span>
        </div>
      }
    >
      <div className="min-h-0 flex-1">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={data} margin={{ top: 8, right: 12, left: -18, bottom: 0 }}>
            <defs>
              <linearGradient id="gEntregas" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={accent} stopOpacity={0.35} />
                <stop offset="100%" stopColor={accent} stopOpacity={0} />
              </linearGradient>
              <linearGradient id="gHechas" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={accent2} stopOpacity={0.25} />
                <stop offset="100%" stopColor={accent2} stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid stroke="rgba(255,255,255,0.05)" vertical={false} />
            <XAxis dataKey="label" tick={{ fill: "#64748b", fontSize: 10 }} axisLine={false} tickLine={false} interval={1} />
            <YAxis allowDecimals={false} tick={{ fill: "#64748b", fontSize: 10 }} axisLine={false} tickLine={false} width={40} />
            {currentLabel && (
              <ReferenceLine x={currentLabel} stroke={accent} strokeOpacity={0.5} strokeDasharray="3 4"
                label={{ value: tr("Hoy"), fill: accent, fontSize: 10, position: "insideTopRight" }} />
            )}
            <Tooltip
              cursor={{ stroke: "rgba(255,255,255,0.15)" }}
              contentStyle={{ background: "rgba(2,6,23,0.85)", border: "1px solid rgba(255,255,255,0.1)", borderRadius: 10, backdropFilter: "blur(8px)", fontSize: 12 }}
              labelStyle={{ color: "#94a3b8" }}
              labelFormatter={(l) => tr("Semana del {l}", { l: String(l) })}
            />
            <Area type="monotone" dataKey="entregas" name={tr("Entregas")} stroke={accent} strokeWidth={2} fill="url(#gEntregas)" dot={false} activeDot={{ r: 4, strokeWidth: 0 }} />
            <Area type="monotone" dataKey="hechas" name={tr("Hechas")} stroke={accent2} strokeWidth={1.5} fill="url(#gHechas)" dot={false} activeDot={{ r: 4, strokeWidth: 0 }} />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </Panel>
  );
}

function Legend({ color, label }: { color: string; label: string }) {
  return (
    <span className="flex items-center gap-1.5">
      <span className="h-1.5 w-3 rounded-full" style={{ background: color }} />
      {label}
    </span>
  );
}
