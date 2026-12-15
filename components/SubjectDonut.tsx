"use client";

import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import { PieChart as PieIcon } from "lucide-react";
import type { SubjectDTO } from "@/lib/types";
import { Panel } from "./Panel";
import { tr } from "@/lib/i18n";

/**
 * Donut: cada porción es lo entregado de una asignatura; el gris es lo pendiente.
 * En el centro, el % global. A la derecha, el % de cada asignatura.
 */
export function SubjectDonut({ subjects, className, highlight }: { subjects: SubjectDTO[]; className?: string; highlight?: boolean }) {
  const withTasks = subjects.filter((s) => s.total > 0);
  const total = withTasks.reduce((a, s) => a + s.total, 0);
  const done = withTasks.reduce((a, s) => a + s.done, 0);
  const pct = total ? Math.round((done / total) * 100) : 0;
  const slices = [
    ...withTasks.filter((s) => s.done > 0).map((s) => ({ name: s.code, value: s.done, color: s.color })),
    { name: tr("Pendiente"), value: total - done, color: "rgba(255,255,255,0.07)" },
  ];

  return (
    <Panel icon={PieIcon} title={tr("Progreso por asignatura")} className={className} highlight={highlight} bodyClassName="flex items-center gap-2 px-3 py-2">
      <div className="relative h-full min-h-0 w-[46%] min-w-[150px]">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie data={slices} dataKey="value" innerRadius="72%" outerRadius="90%" paddingAngle={1.5} stroke="none" startAngle={90} endAngle={-270} cornerRadius={3}>
              {slices.map((s) => (
                <Cell key={s.name} fill={s.color} />
              ))}
            </Pie>
            <Tooltip
              contentStyle={{ background: "rgba(2,6,23,0.85)", border: "1px solid rgba(255,255,255,0.1)", borderRadius: 10, fontSize: 12 }}
              itemStyle={{ color: "#e2e8f0" }}
            />
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-4xl font-extralight text-white">
            {pct}
            <span className="text-base text-slate-400">%</span>
          </span>
          <span className="text-[10px] uppercase tracking-[0.15em] text-slate-500">{tr("entregado")}</span>
        </div>
      </div>
      <ul className="thin-scroll grid max-h-full flex-1 grid-cols-1 gap-x-3 gap-y-1.5 overflow-y-auto pr-1 text-[11.5px]">
        {withTasks.map((s) => (
          <li key={s.id} className="flex items-center gap-2">
            <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: s.color, boxShadow: `0 0 6px ${s.color}` }} />
            <span className="truncate text-slate-300">{s.code}</span>
            <span className="ml-auto font-light tabular-nums text-slate-400">{Math.round((s.done / s.total) * 100)}%</span>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
