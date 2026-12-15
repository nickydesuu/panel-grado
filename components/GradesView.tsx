"use client";

import { useEffect, useMemo, useState } from "react";
import clsx from "clsx";
import { Award, ChevronDown, ExternalLink, Eye, EyeOff, FileText, ListChecks, MessageSquareText } from "lucide-react";
import type { GradeDTO, SubjectDTO } from "@/lib/types";
import { fmt } from "@/lib/format";
import { normalize } from "@/lib/subjects";
import { tr } from "@/lib/i18n";
import { Panel } from "./Panel";

type StatusFilter = "all" | "passed" | "failed" | "pending";

const STATUS_FILTERS: { key: StatusFilter; label: string }[] = [
  { key: "all", label: "Todas" },
  { key: "passed", label: "Aprobadas" },
  { key: "failed", label: "Suspendidas" },
  { key: "pending", label: "Sin nota todavía" },
];

const HIDE_KEY = "panel_grades_hide";
const fmt10 = (n: number) => n.toLocaleString(undefined, { maximumFractionDigits: 1 });

/** Media sobre 10 de las notas que la tienen. */
function average(list: GradeDTO[]): number | null {
  const nums = list.map((g) => g.outOf10).filter((n): n is number => n != null);
  return nums.length ? Math.round((nums.reduce((a, b) => a + b, 0) / nums.length) * 10) / 10 : null;
}

/**
 * Apartado "Notas": tareas entregadas y calificadas de Moodle (también las de antes de la fecha de corte),
 * separadas por asignatura, con filtros de aprobadas / suspendidas / sin nota.
 */
export function GradesView({ grades, subjects, query }: { grades: GradeDTO[]; subjects: SubjectDTO[]; query: string }) {
  const [status, setStatus] = useState<StatusFilter>("all");
  const [subject, setSubject] = useState<string>("all");
  const [open, setOpen] = useState<string | null>(null);
  // Ocultar aprobadas / suspendidas de la lista (se recuerda en este PC)
  const [hide, setHide] = useState<{ passed: boolean; failed: boolean }>({ passed: false, failed: false });
  useEffect(() => {
    try { const v = JSON.parse(localStorage.getItem(HIDE_KEY) ?? "null"); if (v) setHide({ passed: !!v.passed, failed: !!v.failed }); } catch {}
  }, []);
  const toggleHide = (k: "passed" | "failed") => setHide((h) => {
    const n = { ...h, [k]: !h[k] };
    localStorage.setItem(HIDE_KEY, JSON.stringify(n));
    return n;
  });
  // Media global: de todo o de una asignatura
  const [avgOf, setAvgOf] = useState<string>("all");

  const subjectById = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects]);
  // Solo asignaturas visibles
  const visible = useMemo(() => grades.filter((g) => !g.subjectId || subjectById.has(g.subjectId)), [grades, subjectById]);

  const filtered = useMemo(() => {
    const q = normalize(query.trim());
    return visible.filter((g) => {
      if (subject !== "all" && g.subjectId !== subject) return false;
      if (status === "passed" && g.passed !== true) return false;
      if (status === "failed" && g.passed !== false) return false;
      if (status === "pending" && g.grade !== null) return false;
      if (hide.passed && g.passed === true) return false;
      if (hide.failed && g.passed === false) return false;
      if (q && !normalize(`${g.name} ${subjectById.get(g.subjectId ?? "")?.code ?? ""}`).includes(q)) return false;
      return true;
    });
  }, [visible, subject, status, query, subjectById, hide]);

  const groups = useMemo(() => {
    const m = new Map<string, GradeDTO[]>();
    for (const g of filtered) {
      const k = g.subjectId ?? "";
      if (!m.has(k)) m.set(k, []);
      m.get(k)!.push(g);
    }
    return [...m.entries()].sort((a, b) => (subjectById.get(a[0])?.code ?? "").localeCompare(subjectById.get(b[0])?.code ?? ""));
  }, [filtered, subjectById]);

  const graded = visible.filter((g) => g.grade !== null);
  const counts = {
    passed: graded.filter((g) => g.passed === true).length,
    failed: graded.filter((g) => g.passed === false).length,
    pending: visible.filter((g) => g.grade === null).length,
  };
  const avg = average(avgOf === "all" ? visible : visible.filter((g) => g.subjectId === avgOf));
  const hidden = subjects.filter((s) => s.gradesVisible === false);
  const withGrades = subjects.filter((s) => visible.some((g) => g.subjectId === s.id));
  const withMarks = subjects.filter((s) => visible.some((g) => g.subjectId === s.id && g.outOf10 != null));

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      {/* Resumen */}
      <section className="grid shrink-0 grid-cols-4 gap-3">
        <Stat
          label={avgOf === "all" ? tr("Media global") : tr("Media")}
          value={avg == null ? "–" : fmt10(avg)}
          unit={avg == null ? undefined : "/10"}
          tone={avg == null ? "muted" : avg >= 5 ? "ok" : "bad"}
          extra={
            <select
              value={avgOf}
              onChange={(e) => setAvgOf(e.target.value)}
              aria-label={tr("Media de")}
              className="mt-1 h-6 max-w-[11rem] truncate rounded-md border border-white/10 bg-white/[0.04] px-1.5 text-[11px] text-slate-300 focus:border-accent/50 focus:outline-none [&>option]:bg-slate-900"
            >
              <option value="all">{tr("Todas las asignaturas")}</option>
              {withMarks.map((s) => <option key={s.id} value={s.id}>{s.code}</option>)}
            </select>
          }
        />
        <Stat label={tr("Aprobadas")} value={String(counts.passed)} tone="ok" hidden={hide.passed} onToggle={() => toggleHide("passed")} />
        <Stat label={tr("Suspendidas")} value={String(counts.failed)} tone={counts.failed ? "bad" : "muted"} hidden={hide.failed} onToggle={() => toggleHide("failed")} />
        <Stat label={tr("Entregadas sin nota")} value={String(counts.pending)} tone="muted" />
      </section>

      <Panel
        icon={Award}
        title={tr("Notas")}
        className="flex-1"
        bodyClassName="thin-scroll overflow-y-auto"
        right={<span className="text-[11px] text-slate-500">{tr("{n} actividades", { n: filtered.length })}</span>}
      >
        {/* Filtros */}
        <div className="sticky top-0 z-10 space-y-2 border-b border-white/5 bg-[color-mix(in_srgb,var(--glass-tint)_85%,transparent)] px-4 py-3 backdrop-blur">
          <div className="flex flex-wrap gap-1.5">
            {STATUS_FILTERS.map((f) => (
              <Chip key={f.key} active={status === f.key} onClick={() => setStatus(f.key)} label={tr(f.label)} />
            ))}
          </div>
          {withGrades.length > 1 && (
            <div className="flex flex-wrap gap-1.5">
              <Chip active={subject === "all"} onClick={() => setSubject("all")} label={tr("Todas las asignaturas")} />
              {withGrades.map((s) => (
                <Chip key={s.id} active={subject === s.id} onClick={() => setSubject(s.id)} label={s.code} color={s.color} />
              ))}
            </div>
          )}
        </div>

        {hidden.length > 0 && (
          <p className="mx-4 mt-3 rounded-lg border border-amber-400/20 bg-amber-400/5 px-3 py-2 text-[11.5px] text-amber-200/80">
            {tr("Moodle no deja ver las notas de: {lista}", { lista: hidden.map((s) => s.code).join(", ") })}
          </p>
        )}

        {groups.length === 0 ? (
          <div className="flex h-60 flex-col items-center justify-center gap-2 px-6 text-center text-[13px] text-slate-500">
            <Award className="h-6 w-6 text-slate-600" strokeWidth={1.5} />
            {visible.length
              ? tr("Nada coincide con los filtros")
              : tr("Aún no hay entregas ni notas. Se cargan de Moodle al sincronizar (hace falta que el centro tenga la API de Moodle activada).")}
          </div>
        ) : (
          <div className="space-y-4 p-4">
            {groups.map(([sid, list]) => {
              const s = subjectById.get(sid);
              const color = s?.color ?? "#64748b";
              const a = average(list);
              return (
                <section key={sid || "none"} className="overflow-hidden rounded-xl border border-white/5 bg-white/[0.02]">
                  <header className="flex items-center gap-2.5 border-b border-white/5 px-4 py-2.5">
                    <span className="h-2.5 w-2.5 rounded-full" style={{ background: color, boxShadow: `0 0 8px ${color}` }} />
                    <h3 className="truncate text-[13px] font-medium text-slate-100" title={s?.name}>{s?.code ?? tr("Sin asignatura")}</h3>
                    <span className="ml-auto shrink-0 text-[11px] text-slate-500">
                      {tr("{n} aprobadas · {m} suspendidas", { n: list.filter((g) => g.passed === true).length, m: list.filter((g) => g.passed === false).length })}
                    </span>
                    {a != null && (
                      <span className={clsx("shrink-0 rounded-md px-2 py-0.5 text-[11px] font-medium tabular-nums", a >= 5 ? "bg-emerald-400/10 text-emerald-300" : "bg-rose-400/10 text-rose-300")}>
                        {tr("Media {n}", { n: fmt10(a) })}
                      </span>
                    )}
                  </header>
                  <ul className="divide-y divide-white/5">
                    {list.map((g) => {
                      const Icon = g.module === "quiz" ? ListChecks : FileText;
                      const date = g.gradedAt ?? g.submittedAt;
                      const isOpen = open === g.id;
                      return (
                        <li key={g.id} className="px-4 py-2.5">
                          <div className="flex items-center gap-3">
                            <Icon className="h-4 w-4 shrink-0 text-slate-500" strokeWidth={1.5} />
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-[13px] text-slate-100" title={g.name}>{g.name}</p>
                              <p className="text-[11px] text-slate-500">
                                {g.grade !== null
                                  ? date ? tr("Calificada el {fecha}", { fecha: fmt(date, { day: "numeric", month: "short", year: "numeric" }) }) : tr("Calificada")
                                  : date ? tr("Entregada el {fecha} · pendiente de nota", { fecha: fmt(date, { day: "numeric", month: "short", year: "numeric" }) }) : tr("Entregada · pendiente de nota")}
                              </p>
                            </div>
                            {g.url && (
                              <a href={g.url} target="_blank" rel="noreferrer" title={tr("Abrir en Moodle")} className="flex h-7 w-7 items-center justify-center rounded-md text-slate-500 hover:bg-white/5 hover:text-accent">
                                <ExternalLink className="h-3.5 w-3.5" />
                              </a>
                            )}
                            {g.feedback && (
                              <button
                                onClick={() => setOpen(isOpen ? null : g.id)}
                                title={tr("Comentarios del profesor")}
                                className={clsx(
                                  "flex h-7 shrink-0 items-center gap-1.5 rounded-md border px-2 text-[11px] transition",
                                  isOpen ? "border-accent/40 bg-accent/10 text-accent" : "border-white/10 text-slate-300 hover:border-accent/40 hover:text-white",
                                )}
                              >
                                <MessageSquareText className="h-3.5 w-3.5" />
                                {isOpen ? tr("Ocultar comentario") : tr("Ver comentario")}
                                <ChevronDown className={clsx("h-3 w-3 transition", isOpen && "rotate-180")} />
                              </button>
                            )}
                            <GradeBadge g={g} />
                          </div>
                          {isOpen && g.feedback && (
                            <p className="ml-7 mt-2 whitespace-pre-line rounded-lg border border-white/5 bg-white/[0.03] p-2.5 text-[12px] leading-relaxed text-slate-300">{g.feedback}</p>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </section>
              );
            })}
          </div>
        )}
      </Panel>
    </div>
  );
}

/** Nota con color: verde aprobado, rojo suspenso, gris sin nota. */
export function GradeBadge({ g, small }: { g: Pick<GradeDTO, "grade" | "passed" | "outOf10">; small?: boolean }) {
  if (g.grade === null) {
    return <span className={clsx("shrink-0 rounded-md border border-white/10 text-slate-500", small ? "px-1.5 py-px text-[10px]" : "px-2 py-1 text-[11px]")}>{tr("Sin nota")}</span>;
  }
  const tone = g.passed === true ? "border-emerald-400/30 bg-emerald-400/10 text-emerald-300" : g.passed === false ? "border-rose-400/30 bg-rose-400/10 text-rose-300" : "border-white/15 bg-white/[0.05] text-slate-200";
  const asNum = Number(g.grade.replace(",", "."));
  const showTen = g.outOf10 != null && !(Number.isFinite(asNum) && Math.abs(asNum - g.outOf10) < 0.05);
  return (
    <span className={clsx("flex shrink-0 items-baseline gap-1 rounded-md border font-medium tabular-nums", tone, small ? "px-1.5 py-px text-[10px]" : "min-w-[3rem] justify-center px-2 py-1 text-[13px]")}
      title={g.outOf10 != null ? tr("{n} sobre 10", { n: fmt10(g.outOf10) }) : undefined}>
      {g.grade}
      {!small && showTen && <span className="text-[10px] font-normal opacity-70">{fmt10(g.outOf10!)}</span>}
    </span>
  );
}

function Stat({ label, value, unit, tone, extra, hidden, onToggle }: {
  label: string; value: string; unit?: string; tone: "ok" | "bad" | "muted";
  extra?: React.ReactNode;
  /** Botón de ojo: ocultar / mostrar esas notas en la lista. */
  hidden?: boolean; onToggle?: () => void;
}) {
  return (
    <div className={clsx("glass relative flex items-center gap-4 px-5 py-4 transition-opacity", hidden && "opacity-60")}>
      <span className={clsx("text-3xl font-extralight tabular-nums", tone === "ok" ? "text-emerald-300" : tone === "bad" ? "text-rose-300" : "text-slate-200")}>
        {value}
        {unit && <span className="ml-0.5 text-sm text-slate-500">{unit}</span>}
      </span>
      <div className="min-w-0">
        <span className="block text-[12.5px] text-slate-400">{label}</span>
        {hidden && <span className="block text-[10.5px] text-slate-500">{tr("Ocultas en la lista")}</span>}
        {extra}
      </div>
      {onToggle && (
        <button
          onClick={onToggle}
          title={hidden ? tr("Mostrar en la lista") : tr("Ocultar de la lista")}
          aria-pressed={hidden}
          className="absolute right-2 top-2 flex h-6 w-6 items-center justify-center rounded-md text-slate-500 transition hover:bg-white/5 hover:text-slate-200"
        >
          {hidden ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
        </button>
      )}
    </div>
  );
}

function Chip({ active, onClick, label, color }: { active: boolean; onClick: () => void; label: string; color?: string }) {
  return (
    <button
      onClick={onClick}
      className={clsx(
        "flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] transition",
        active ? "border-accent/50 bg-accent/10 text-white" : "border-white/10 text-slate-400 hover:text-slate-200",
      )}
    >
      {color && <span className="h-1.5 w-1.5 rounded-full" style={{ background: color }} />}
      {label}
    </button>
  );
}
