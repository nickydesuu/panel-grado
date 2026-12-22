"use client";

import { useMemo, useState } from "react";
import clsx from "clsx";
import { ChevronLeft, ChevronRight, Coffee, Minus, Pencil, Plus, StickyNote, Trash2, X } from "lucide-react";
import type { ClassNoteDTO, SubjectDTO } from "@/lib/types";
import { emptyTimetable, m1in1Timetable, newBlockId, s1sxTimetable, textOn, type Timetable, type TimetableBlock } from "@/lib/timetable";
import { addDaysKey, dayKey, fmt, weekStartKey } from "@/lib/format";
import { tr } from "@/lib/i18n";
import { useDialogs } from "./Dialogs";

const DAY_NAMES = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"];
const PALETTE = ["#00b0f0", "#ffc000", "#00b050", "#e2efda", "#7030a0", "#d6dce4", "#ffff00", "#ff0000", "#002060", "#f472b6", "#fb923c", "#94a3b8"];

/**
 * Apartado "Clases": el horario semanal en grande (bloques de colores, como el horario del centro)
 * y una columna estrecha con notas pequeñas ("martes 24/10 entramos a las 18").
 */
export function ClassesView({
  timetable: saved, setTimetable, notes, setNotes, subjects, now,
}: {
  timetable: Timetable | null;
  setTimetable: (t: Timetable | null) => void;
  notes: ClassNoteDTO[];
  setNotes: (fn: (n: ClassNoteDTO[]) => ClassNoteDTO[]) => void;
  subjects: SubjectDTO[];
  now: string;
}) {
  const { confirm, toast } = useDialogs();
  const [draft, setDraft] = useState<Timetable | null>(null); // en edición
  const [selected, setSelected] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [week, setWeek] = useState(() => weekStartKey(now));
  const today = dayKey(now);
  const t = draft ?? saved;
  const editing = Boolean(draft);

  async function persist(next: Timetable | null) {
    setSaving(true);
    const res = await fetch("/api/timetable", { method: "PUT", body: JSON.stringify({ timetable: next }) }).catch(() => null);
    setSaving(false);
    if (!res?.ok) { toast(tr("No se ha podido guardar"), "error"); return false; }
    setTimetable(next);
    return true;
  }

  function start(from: Timetable) {
    setDraft(structuredClone(from));
    setSelected(null);
  }

  // ----- edición -----
  const edit = (fn: (d: Timetable) => void) => setDraft((d) => { if (!d) return d; const c = structuredClone(d); fn(c); return c; });
  const sel = draft?.blocks.find((b) => b.id === selected) ?? null;
  const occupied = (d: Timetable, day: number, row: number, except?: string) =>
    d.blocks.some((b) => b.id !== except && b.day === day && row >= b.row && row < b.row + b.span);

  function addBlock(day: number, row: number) {
    if (!draft || occupied(draft, day, row)) return;
    const b: TimetableBlock = { id: newBlockId(), day, row, span: 1, label: tr("Nueva clase"), color: PALETTE[draft.blocks.length % PALETTE.length] };
    edit((d) => { d.blocks.push(b); });
    setSelected(b.id);
  }
  function patchBlock(p: Partial<TimetableBlock>) {
    edit((d) => { const b = d.blocks.find((x) => x.id === selected); if (b) Object.assign(b, p); });
  }
  function setSpan(delta: number) {
    if (!draft || !sel) return;
    const span = sel.span + delta;
    if (span < 1 || sel.row + span > draft.rows.length) return;
    if (delta > 0 && (draft.rows[sel.row + span - 1]?.break || occupied(draft, sel.day, sel.row + span - 1, sel.id))) return;
    patchBlock({ span });
  }
  function addRow(isBreak: boolean) {
    edit((d) => {
      const last = d.rows[d.rows.length - 1];
      const start = last?.end || "15:30";
      const [h, m] = start.split(":").map(Number);
      const mins = h * 60 + m + (isBreak ? 30 : 60);
      const end = `${String(Math.floor(mins / 60) % 24).padStart(2, "0")}:${String(mins % 60).padStart(2, "0")}`;
      d.rows.push(isBreak ? { start, end, break: true, label: tr("Descanso") } : { start, end });
    });
  }
  function removeRow(i: number) {
    edit((d) => {
      d.rows.splice(i, 1);
      d.blocks = d.blocks.flatMap((b) => {
        if (b.row === i && b.span === 1) return [];
        if (b.row > i) return [{ ...b, row: b.row - 1 }];
        if (b.row <= i && b.row + b.span > i) return [{ ...b, span: b.span - 1 }];
        return [b];
      });
    });
  }

  // ----- notas -----
  const [noteText, setNoteText] = useState("");
  const [noteDate, setNoteDate] = useState("");
  const [showPast, setShowPast] = useState(false);
  async function addNote() {
    const text = noteText.trim();
    if (!text) return;
    const res = await fetch("/api/class-notes", { method: "POST", body: JSON.stringify({ text, date: noteDate || null }) }).catch(() => null);
    const json = await res?.json().catch(() => null);
    if (!res?.ok) return toast(json?.error ? tr(json.error) : tr("No se ha podido guardar"), "error");
    setNotes((ns) => [...ns, json.note]);
    setNoteText("");
  }
  async function removeNote(id: string) {
    setNotes((ns) => ns.filter((n) => n.id !== id));
    await fetch(`/api/class-notes?id=${encodeURIComponent(id)}`, { method: "DELETE" }).catch(() => null);
  }
  const sortedNotes = useMemo(() => {
    const key = (n: ClassNoteDTO) => n.date ?? "9999";
    return [...notes].sort((a, b) => key(a).localeCompare(key(b)) || a.createdAt.localeCompare(b.createdAt));
  }, [notes]);
  const upcoming = sortedNotes.filter((n) => !n.date || n.date >= today);
  const past = sortedNotes.filter((n) => n.date && n.date < today).reverse();
  const notesByDay = useMemo(() => {
    const m = new Map<string, number>();
    for (const n of notes) if (n.date) m.set(n.date, (m.get(n.date) ?? 0) + 1);
    return m;
  }, [notes]);

  // ----- sin horario -----
  if (!t) {
    return (
      <div className="flex min-h-0 flex-1 gap-3">
        <section className="glass flex flex-1 flex-col items-center justify-center gap-4 p-8 text-center">
          <Coffee className="h-8 w-8 text-slate-500" strokeWidth={1.5} />
          <h2 className="text-lg font-light text-white">{tr("Aún no tienes tu horario de clases")}</h2>
          <p className="max-w-md text-[13px] text-slate-400">{tr("Puedes empezar con la plantilla del grupo S1SX o M1IN1 (curso 2026-2027) o crear el tuyo desde cero. Después se edita todo: clases, colores y horas.")}</p>
          <div className="flex flex-wrap justify-center gap-2">
            <button onClick={() => start(s1sxTimetable())} className="h-10 rounded-lg border border-accent/40 bg-accent/15 px-4 text-sm font-medium text-accent hover:bg-accent/25">{tr("Usar la plantilla S1SX 2026-2027")}</button>
            <button onClick={() => start(m1in1Timetable(tr("Hora libre"), tr("Descanso")))} className="h-10 rounded-lg border border-accent/40 bg-accent/15 px-4 text-sm font-medium text-accent hover:bg-accent/25">{tr("Usar la plantilla M1IN1 2026-2027")}</button>
            <button onClick={() => start(emptyTimetable(tr("Mi horario"), tr("Descanso")))} className="h-10 rounded-lg border border-white/10 bg-white/[0.05] px-4 text-sm text-slate-200 hover:bg-white/10">{tr("Empezar desde cero")}</button>
          </div>
        </section>
        {renderNotes()}
      </div>
    );
  }

  const cols = Array.from({ length: t.days }, (_, i) => i);
  const dates = cols.map((i) => addDaysKey(week, i));
  const gridRows = ["auto", ...t.rows.map((r) => (r.break ? "minmax(34px,auto)" : "minmax(56px,1fr)"))].join(" ");

  return (
    <div className="flex min-h-0 flex-1 gap-3">
      <section className="glass flex min-w-0 flex-1 flex-col p-5">
        {/* Cabecera */}
        <div className="mb-4 flex items-center gap-3">
          <div className="flex items-center gap-1">
            <IconBtn title={tr("Semana anterior")} onClick={() => setWeek((w) => addDaysKey(w, -7))}><ChevronLeft className="h-4 w-4" /></IconBtn>
            <button onClick={() => setWeek(weekStartKey(now))} className="h-7 rounded-md border border-white/10 px-2 text-[11px] text-slate-300 hover:text-white">{tr("Hoy")}</button>
            <IconBtn title={tr("Semana siguiente")} onClick={() => setWeek((w) => addDaysKey(w, 7))}><ChevronRight className="h-4 w-4" /></IconBtn>
          </div>
          {editing ? (
            <input value={t.title} onChange={(e) => edit((d) => { d.title = e.target.value; })} placeholder={tr("Título del horario")}
              className="mx-auto h-10 w-[28rem] max-w-full rounded-lg border border-white/10 bg-white/[0.04] px-3 text-center text-xl font-light text-white focus:border-accent/50 focus:outline-none" />
          ) : (
            <h2 className="mx-auto truncate text-center text-2xl font-light tracking-wide text-white">{t.title || tr("Horario de clases")}</h2>
          )}
          {editing ? (
            <div className="flex items-center gap-2">
              <button onClick={() => { setDraft(null); setSelected(null); }} className="h-8 rounded-lg px-3 text-[12px] text-slate-400 hover:bg-white/5">{tr("Cancelar")}</button>
              <button disabled={saving} onClick={async () => { if (await persist(draft)) { setDraft(null); setSelected(null); } }}
                className="h-8 rounded-lg border border-accent/40 bg-accent/15 px-3 text-[12px] font-medium text-accent hover:bg-accent/25 disabled:opacity-50">
                {saving ? tr("Guardando…") : tr("Guardar horario")}
              </button>
            </div>
          ) : (
            <button onClick={() => start(t)} className="flex h-8 items-center gap-1.5 rounded-lg border border-white/10 px-3 text-[12px] text-slate-300 hover:border-accent/40 hover:text-white">
              <Pencil className="h-3.5 w-3.5" /> {tr("Editar horario")}
            </button>
          )}
        </div>

        {/* Horario */}
        <div className="thin-scroll min-h-0 flex-1 overflow-auto">
          <div className="grid h-full min-h-[420px] gap-px" style={{ gridTemplateColumns: `76px repeat(${t.days}, minmax(90px, 1fr))`, gridTemplateRows: gridRows }}>
            <div />
            {cols.map((i) => {
              const isToday = dates[i] === today;
              const count = notesByDay.get(dates[i]) ?? 0;
              return (
                <div key={i} className={clsx("rounded-t-lg px-2 pb-2 text-center", isToday && "bg-accent/10")}>
                  <p className={clsx("text-[13px]", isToday ? "font-medium text-accent" : "text-slate-200")}>{tr(DAY_NAMES[i])}</p>
                  <p className="text-[11px] text-slate-500">
                    {fmt(`${dates[i]}T12:00:00Z`, { day: "2-digit", month: "2-digit" })}
                    {count > 0 && <span className="ml-1.5 inline-flex items-center gap-0.5 text-amber-300" title={tr("{n} nota(s) este día", { n: count })}><StickyNote className="h-3 w-3" />{count}</span>}
                  </p>
                </div>
              );
            })}

            {t.rows.map((r, ri) => (
              <TimeCell key={`t${ri}`} ri={ri} r={r} editing={editing}
                onChange={(p) => edit((d) => { Object.assign(d.rows[ri], p); })} onRemove={() => removeRow(ri)} />
            ))}

            {/* Casillas vacías (y descansos) */}
            {t.rows.flatMap((r, ri) => cols.map((ci) => (
              r.break ? (
                <div key={`c${ri}-${ci}`} style={{ gridColumn: ci + 2, gridRow: ri + 2 }}
                  className="flex items-center justify-center border-y border-white/5 bg-white/[0.02] text-[12px] italic text-slate-400">
                  {editing && ci === 0 ? (
                    <input value={r.label ?? ""} onChange={(e) => edit((d) => { d.rows[ri].label = e.target.value; })}
                      className="h-6 w-full rounded border border-white/10 bg-transparent px-1 text-center text-[12px] italic text-slate-200" />
                  ) : r.label}
                </div>
              ) : (
                <button key={`c${ri}-${ci}`} type="button" disabled={!editing} onClick={() => addBlock(ci, ri)} style={{ gridColumn: ci + 2, gridRow: ri + 2 }}
                  className={clsx("rounded-md border border-white/[0.05] bg-white/[0.015]", editing && "group hover:border-accent/40 hover:bg-accent/5", dates[ci] === today && "bg-accent/[0.03]")}>
                  {editing && <Plus className="mx-auto h-4 w-4 text-slate-600 opacity-0 group-hover:opacity-100" />}
                </button>
              )
            )))}

            {/* Clases */}
            {t.blocks.filter((b) => b.day < t.days).map((b) => (
              <button key={b.id} type="button" onClick={() => editing && setSelected(b.id)} style={{ gridColumn: b.day + 2, gridRow: `${b.row + 2} / span ${b.span}`, background: b.color, color: textOn(b.color) }}
                className={clsx("relative z-10 flex flex-col items-center overflow-hidden rounded-md px-2 pt-2 text-center shadow-lg shadow-black/30",
                  editing ? "cursor-pointer" : "cursor-default", selected === b.id && "ring-2 ring-white ring-offset-2 ring-offset-[#04060d]")}>
                <span className="whitespace-pre-line text-[clamp(12px,1.05vw,17px)] font-medium leading-tight">{b.label}</span>
              </button>
            ))}
          </div>
        </div>

        {editing && (
          <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-white/5 pt-3 text-[12px]">
            <button onClick={() => addRow(false)} className="flex h-8 items-center gap-1.5 rounded-lg border border-white/10 px-3 text-slate-300 hover:text-white"><Plus className="h-3.5 w-3.5" /> {tr("Añadir franja")}</button>
            <button onClick={() => addRow(true)} className="flex h-8 items-center gap-1.5 rounded-lg border border-white/10 px-3 text-slate-300 hover:text-white"><Coffee className="h-3.5 w-3.5" /> {tr("Añadir descanso")}</button>
            <label className="flex items-center gap-2 text-slate-400">
              {tr("Días")}
              <select value={t.days} onChange={(e) => edit((d) => { d.days = Number(e.target.value); d.blocks = d.blocks.filter((b) => b.day < d.days); })}
                className="h-8 rounded-lg border border-white/10 bg-white/[0.04] px-2 text-slate-200 [&>option]:bg-slate-900">
                <option value={5}>{tr("Lunes a viernes")}</option>
                <option value={6}>{tr("Lunes a sábado")}</option>
                <option value={7}>{tr("Toda la semana")}</option>
              </select>
            </label>
            <span className="text-slate-500">{tr("Pulsa una casilla vacía para añadir una clase, o una clase para cambiarla.")}</span>
            <button onClick={async () => {
              if (await confirm({ title: tr("¿Borrar el horario?"), message: tr("Se quitará todo el horario (las notas no se tocan)."), confirmLabel: tr("Borrar"), danger: true })) {
                if (await persist(null)) { setDraft(null); setSelected(null); }
              }
            }} className="ml-auto flex h-8 items-center gap-1.5 rounded-lg px-3 text-slate-500 hover:bg-white/5 hover:text-rose-300"><Trash2 className="h-3.5 w-3.5" /> {tr("Borrar horario")}</button>
          </div>
        )}
      </section>

      {editing && sel ? (
        <aside className="glass flex w-[270px] shrink-0 flex-col gap-4 p-4">
          <div className="flex items-center">
            <h3 className="text-[13px] font-medium text-white">{tr("Clase")}</h3>
            <button onClick={() => setSelected(null)} className="ml-auto rounded p-1 text-slate-500 hover:bg-white/5 hover:text-white"><X className="h-4 w-4" /></button>
          </div>
          <label className="block">
            <span className="mb-1 block text-[11px] uppercase tracking-wider text-slate-500">{tr("Nombre")}</span>
            <textarea value={sel.label} onChange={(e) => patchBlock({ label: e.target.value })} rows={2}
              className="w-full resize-none rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-2 text-sm text-slate-100 focus:border-accent/50 focus:outline-none" />
          </label>
          {subjects.length > 0 && (
            <div>
              <span className="mb-1 block text-[11px] uppercase tracking-wider text-slate-500">{tr("Tus asignaturas")}</span>
              <div className="flex flex-wrap gap-1">
                {subjects.map((s) => (
                  <button key={s.id} onClick={() => patchBlock({ label: s.code, color: s.color })} className="flex items-center gap-1 rounded-full border border-white/10 px-2 py-0.5 text-[11px] text-slate-300 hover:text-white">
                    <span className="h-2 w-2 rounded-full" style={{ background: s.color }} />{s.code}
                  </button>
                ))}
              </div>
            </div>
          )}
          <div>
            <span className="mb-1 block text-[11px] uppercase tracking-wider text-slate-500">{tr("Color")}</span>
            <div className="flex flex-wrap items-center gap-1.5">
              {PALETTE.map((c) => (
                <button key={c} onClick={() => patchBlock({ color: c })} title={c} style={{ background: c }}
                  className={clsx("h-6 w-6 rounded-md border", sel.color === c ? "border-white" : "border-black/30")} />
              ))}
              <input type="color" value={sel.color} onChange={(e) => patchBlock({ color: e.target.value })} className="h-6 w-8" title={tr("Otro color")} />
            </div>
          </div>
          <div>
            <span className="mb-1 block text-[11px] uppercase tracking-wider text-slate-500">{tr("Duración")}</span>
            <div className="flex items-center gap-2">
              <IconBtn title={tr("Una franja menos")} onClick={() => setSpan(-1)}><Minus className="h-4 w-4" /></IconBtn>
              <span className="text-sm text-slate-200">{tr(sel.span === 1 ? "{n} franja" : "{n} franjas", { n: sel.span })}</span>
              <IconBtn title={tr("Una franja más")} onClick={() => setSpan(1)}><Plus className="h-4 w-4" /></IconBtn>
            </div>
          </div>
          <button onClick={() => { edit((d) => { d.blocks = d.blocks.filter((b) => b.id !== sel.id); }); setSelected(null); }}
            className="mt-auto flex h-9 items-center justify-center gap-1.5 rounded-lg border border-rose-400/30 bg-rose-500/10 text-[12px] text-rose-200 hover:bg-rose-500/20">
            <Trash2 className="h-3.5 w-3.5" /> {tr("Quitar esta clase")}
          </button>
        </aside>
      ) : (
        renderNotes()
      )}
    </div>
  );

  /** Columna estrecha de notas pequeñas. */
  function renderNotes() {
    return (
      <aside className="glass flex w-[270px] shrink-0 flex-col">
        <header className="flex h-11 shrink-0 items-center gap-2 border-b border-white/5 px-4">
          <StickyNote className="h-4 w-4 text-amber-300" strokeWidth={1.5} />
          <h3 className="text-[13px] font-medium text-slate-200">{tr("Notas de clase")}</h3>
        </header>
        <div className="space-y-1.5 border-b border-white/5 p-3">
          <input value={noteText} onChange={(e) => setNoteText(e.target.value)} onKeyDown={(e) => e.key === "Enter" && addNote()} maxLength={200}
            placeholder={tr("Ej: entramos a las 18:00")}
            className="h-8 w-full rounded-md border border-white/10 bg-white/[0.04] px-2 text-[12px] text-slate-100 placeholder:text-slate-500 focus:border-accent/50 focus:outline-none" />
          <div className="flex gap-1.5">
            <input type="date" value={noteDate} onChange={(e) => setNoteDate(e.target.value)} title={tr("Día (opcional)")}
              className="h-7 min-w-0 flex-1 rounded-md border border-white/10 bg-white/[0.04] px-1.5 text-[11px] text-slate-300 [color-scheme:dark]" />
            <button onClick={addNote} disabled={!noteText.trim()} className="flex h-7 items-center gap-1 rounded-md border border-accent/40 bg-accent/10 px-2 text-[11px] text-accent hover:bg-accent/20 disabled:opacity-40">
              <Plus className="h-3 w-3" /> {tr("Añadir")}
            </button>
          </div>
        </div>
        <ul className="thin-scroll min-h-0 flex-1 space-y-1 overflow-y-auto p-2">
          {upcoming.length === 0 && <li className="px-2 py-4 text-center text-[11.5px] text-slate-500">{tr("Sin notas. Apunta cambios de horario, aulas, avisos…")}</li>}
          {upcoming.map((n) => renderNote(n))}
          {past.length > 0 && (
            <li className="pt-2">
              <button onClick={() => setShowPast((v) => !v)} className="px-2 text-[11px] text-slate-500 hover:text-slate-300">
                {showPast ? tr("Ocultar anteriores") : tr("Ver anteriores ({n})", { n: past.length })}
              </button>
            </li>
          )}
          {showPast && past.map((n) => renderNote(n, true))}
        </ul>
      </aside>
    );
  }

  function renderNote(n: ClassNoteDTO, dim?: boolean) {
    const isToday = n.date === today;
    return (
      <li key={n.id} className={clsx("group flex items-start gap-2 rounded-md px-2 py-1.5 hover:bg-white/[0.03]", dim && "opacity-50")}>
        {n.date && (
          <span className={clsx("mt-px shrink-0 rounded px-1.5 py-px text-[10px] font-medium tabular-nums", isToday ? "bg-amber-400/20 text-amber-200" : "bg-white/[0.06] text-slate-300")}>
            {fmt(`${n.date}T12:00:00Z`, { weekday: "short", day: "2-digit", month: "2-digit" })}
          </span>
        )}
        <span className="min-w-0 flex-1 break-words text-[12px] leading-snug text-slate-200">{n.text}</span>
        <button onClick={() => removeNote(n.id)} title={tr("Borrar")} className="shrink-0 rounded p-0.5 text-slate-600 opacity-0 hover:text-rose-300 group-hover:opacity-100">
          <X className="h-3 w-3" />
        </button>
      </li>
    );
  }
}

function TimeCell({ ri, r, editing, onChange, onRemove }: {
  ri: number; r: Timetable["rows"][number]; editing: boolean;
  onChange: (p: Partial<Timetable["rows"][number]>) => void; onRemove: () => void;
}) {
  const style = { gridColumn: 1, gridRow: ri + 2 };
  if (editing) {
    return (
      <div style={style} className="flex flex-col items-center justify-center gap-0.5 pr-1">
        <input value={r.start} onChange={(e) => onChange({ start: e.target.value })} className="h-6 w-14 rounded border border-white/10 bg-transparent text-center text-[11px] text-slate-200" />
        {!r.break && <input value={r.end} onChange={(e) => onChange({ end: e.target.value })} className="h-6 w-14 rounded border border-white/10 bg-transparent text-center text-[11px] text-slate-200" />}
        <button onClick={onRemove} title={tr("Quitar esta franja")} className="text-slate-600 hover:text-rose-300"><X className="h-3 w-3" /></button>
      </div>
    );
  }
  if (r.break) return <div style={style} />;
  return (
    <div style={style} className="flex flex-col items-center justify-center pr-1 text-[13px] font-light tabular-nums leading-tight text-slate-300">
      <span>{r.start}</span>
      <span className="text-slate-500">{r.end}</span>
    </div>
  );
}

function IconBtn({ title, onClick, children }: { title: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button onClick={onClick} title={title} className="flex h-7 w-7 items-center justify-center rounded-md border border-white/10 text-slate-400 hover:text-white">{children}</button>
  );
}
