"use client";

import { useEffect, useRef, useState } from "react";
import clsx from "clsx";
import { CalendarOff, FileText, FolderOpen, Link2, Plus, Trash2, X } from "lucide-react";
import type { SubjectDTO, TaskDTO, TaskStatus, TaskTypeDTO } from "@/lib/types";
import { useDialogs } from "./Dialogs";
import { tr } from "@/lib/i18n";

/** Tipos de serie: siempre están y no se pueden borrar. */
export const BUILTIN_TYPES = [
  { value: "assign", label: "Tarea" },
  { value: "exam", label: "Examen" },
];
/** Tipos que pone la sincronización (Moodle / calendario): no se ofrecen al crear, pero se muestran. */
const SYNC_TYPES = [
  { value: "quiz", label: "Cuestionario" },
  { value: "event", label: "Evento" },
];
const NEW_TYPE = "__new";

/** Nombre del tipo de una tarea (de serie o propio). */
export function typeLabel(type: string, taskTypes: TaskTypeDTO[]): string {
  if (type.startsWith("c:")) return taskTypes.find((t) => t.id === type.slice(2))?.name ?? tr("Otro");
  return tr([...BUILTIN_TYPES, ...SYNC_TYPES].find((t) => t.value === type)?.label ?? "Tarea");
}

export interface TaskFormValues {
  title: string;
  subjectId: string | null;
  type: string;
  dueAt: string | null; // ISO
  status: TaskStatus;
  progress: number;
  attachment: string | null;
  /** Solo se envía cuando hay que cambiarlo (las tareas de Moodle conservan su enlace). */
  url?: string | null;
}

type DocMode = "file" | "link";

const STATUS: { key: TaskStatus; label: string }[] = [
  { key: "PENDING", label: "Pendiente" },
  { key: "IN_PROGRESS", label: "En progreso" },
  { key: "SUBMITTED", label: "Entregada" },
];

export const PROGRESS_STEPS = [0, 10, 20, 30, 40, 50, 60, 70, 80, 90];

const pad = (n: number) => String(n).padStart(2, "0");
/** Fecha → formato de <input type="datetime-local"> en tu hora local. */
function toLocalInput(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
function tomorrowLocal(): string {
  const d = new Date(Date.now() + 86_400_000);
  d.setHours(23, 59, 0, 0);
  return toLocalInput(d);
}
export function fileName(p: string): string {
  return p.split(/[\\/]/).pop() ?? p;
}

const field = "h-9 w-full rounded-lg border border-white/10 bg-white/[0.04] px-3 text-sm text-slate-100 placeholder:text-slate-500 focus:border-accent/50 focus:outline-none focus:ring-2 focus:ring-accent/15";

/** Formulario para crear (sin `task`) o editar (con `task`) una tarea. */
export function TaskForm({
  subjects, task, defaultDay, onClose, onSubmit, taskTypes, onTaskTypes,
}: {
  subjects: SubjectDTO[];
  /** Tipos propios del usuario ("Prácticas"…) y cómo avisar cuando se crean o borran. */
  taskTypes: TaskTypeDTO[];
  onTaskTypes: (t: TaskTypeDTO[]) => void;
  task?: TaskDTO;
  /** Día (AAAA-MM-DD) con el que empieza una tarea nueva; por defecto, mañana. */
  defaultDay?: string;
  onClose: () => void;
  onSubmit: (values: TaskFormValues) => Promise<string | null>;
}) {
  const editing = Boolean(task);
  const [title, setTitle] = useState(task?.title ?? "");
  const [subjectId, setSubjectId] = useState<string>(task ? task.subject?.id ?? "" : subjects[0]?.id ?? "");
  const [type, setType] = useState(task?.type ?? "assign");
  const [newType, setNewType] = useState("");
  const [typeError, setTypeError] = useState("");
  const [typeBusy, setTypeBusy] = useState(false);
  const { confirm } = useDialogs();
  const customSelected = type.startsWith("c:") ? taskTypes.find((t) => t.id === type.slice(2)) : undefined;

  /** Crea el tipo escrito y lo deja elegido. Devuelve su valor ("c:<id>") o null si falla. */
  async function addType(): Promise<string | null> {
    if (!newType.trim()) return null;
    setTypeBusy(true);
    setTypeError("");
    const res = await fetch("/api/task-types", { method: "POST", body: JSON.stringify({ name: newType }) }).catch(() => null);
    const json = await res?.json().catch(() => null);
    setTypeBusy(false);
    if (!res?.ok) { setTypeError(json?.error ? tr(json.error) : tr("No se pudo crear el tipo")); return null; }
    const created = json.taskType as TaskTypeDTO;
    if (!taskTypes.some((t) => t.id === created.id)) {
      onTaskTypes([...taskTypes, created].sort((a, b) => a.name.localeCompare(b.name, "es")));
    }
    setType(`c:${created.id}`);
    setNewType("");
    return `c:${created.id}`;
  }

  async function removeType(t: TaskTypeDTO) {
    const ok = await confirm({
      title: tr("¿Borrar el tipo \"{name}\"?", { name: t.name }),
      message: tr("Las tareas que lo tengan no se borran: pasan a ser de tipo Tarea."),
      confirmLabel: tr("Borrar tipo"),
      danger: true,
    });
    if (!ok) return;
    const res = await fetch(`/api/task-types/${t.id}`, { method: "DELETE" }).catch(() => null);
    if (!res?.ok) return setTypeError(tr("No se pudo borrar el tipo"));
    onTaskTypes(taskTypes.filter((x) => x.id !== t.id));
    setType("assign");
  }
  // Casilla "Tiene fecha límite": al quitarla la tarea queda sin fecha. Se recuerda la fecha por si la vuelves a marcar.
  const [hasDue, setHasDue] = useState(task ? Boolean(task.dueAt) : true);
  const [due, setDue] = useState(task?.dueAt ? toLocalInput(new Date(task.dueAt)) : defaultDay ? `${defaultDay}T23:59` : tomorrowLocal());
  const [status, setStatus] = useState<TaskStatus>(task?.status ?? "PENDING");
  const [progress, setProgress] = useState(task?.progress ?? 0);
  const [attachment, setAttachment] = useState<string | null>(task?.attachment ?? null);
  // Documento: archivo de tu PC (por defecto) o enlace web.
  // En las tareas de Moodle el enlace es el de la actividad y no se toca salvo que elijas "Enlace web".
  const isManual = !task || task.source === "MANUAL";
  const [docMode, setDocMode] = useState<DocMode>(
    task && !task.attachment && task.url && isManual ? "link" : "file",
  );
  const [link, setLink] = useState(task?.url && isManual ? task.url : "");
  const [picking, setPicking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const titleRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    titleRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !picking && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, picking]);

  // "Examinar…": el servidor (que corre en tu PC) abre el selector de archivos de Windows.
  async function browse() {
    setPicking(true);
    setError(null);
    try {
      const res = await fetch("/api/pick-file", { method: "POST", body: JSON.stringify({ initial: attachment }) });
      const json = await res.json();
      if (!res.ok) setError(json.error ? tr(json.error) : tr("No se pudo abrir el selector"));
      else if (json.path) setAttachment(json.path);
    } catch {
      setError(tr("No se pudo abrir el selector"));
    } finally {
      setPicking(false);
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return setError(tr("Pon un título"));
    // "Otros…" con un nombre escrito pero sin pulsar Añadir: se crea al guardar.
    let finalType = type;
    if (type === NEW_TYPE) {
      if (!newType.trim()) return setError(tr("Escribe el nombre del tipo nuevo o elige otro tipo"));
      const created = await addType();
      if (!created) return;
      finalType = created;
    }
    let dueAt: string | null = null;
    if (hasDue) {
      const d = due ? new Date(due) : null;
      if (!d || Number.isNaN(d.getTime()) || d.getFullYear() < 2000 || d.getFullYear() > 2100) {
        return setError(tr("La fecha no es válida (revisa el año) o quita la casilla «Tiene fecha límite»"));
      }
      dueAt = d.toISOString();
    }
    let url: string | null | undefined;
    if (docMode === "link") {
      url = link.trim() || null;
      if (url && !/^https?:\/\//i.test(url)) url = `https://${url}`; // "google.com" → "https://google.com"
    } else if (isManual) {
      url = null; // tarea tuya en modo archivo: sin enlace
    }
    setSaving(true);
    const err = await onSubmit({
      title: title.trim(),
      subjectId: subjectId || null,
      type: finalType,
      dueAt,
      status,
      progress: status === "IN_PROGRESS" ? progress : 0,
      attachment: docMode === "file" ? attachment : null,
      ...(url !== undefined ? { url } : {}),
    });
    setSaving(false);
    if (err) setError(err);
    else onClose();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm" onMouseDown={() => !picking && onClose()}>
      <form
        onSubmit={submit}
        noValidate
        onMouseDown={(e) => e.stopPropagation()}
        className="glass w-[480px] p-0"
        style={{ background: "color-mix(in srgb, var(--glass-tint) 90%, transparent)" }}
      >
        <header className="flex items-center border-b border-white/5 px-5 py-3.5">
          <h3 className="text-sm font-medium text-white">{editing ? tr("Editar tarea") : tr("Nueva tarea")}</h3>
          <button type="button" onClick={onClose} className="ml-auto rounded p-1 text-slate-500 hover:bg-white/5 hover:text-slate-200">
            <X className="h-4 w-4" />
          </button>
        </header>
        <div className="space-y-4 px-5 py-4">
          <Label text={tr("Título")}>
            <input ref={titleRef} value={title} onChange={(e) => setTitle(e.target.value)} placeholder={tr("Ej: Pràctica 6 · Triggers")} className={field} />
          </Label>
          <div className="grid grid-cols-2 gap-3">
            <Label text={tr("Asignatura")}>
              <select value={subjectId} onChange={(e) => setSubjectId(e.target.value)} className={clsx(field, "[&>option]:bg-slate-900")}>
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>{s.code}</option>
                ))}
                <option value="">{tr("Sin asignatura")}</option>
              </select>
            </Label>
            <Label text={tr("Tipo")}>
              <div className="flex gap-1.5">
                <select value={type} onChange={(e) => { setType(e.target.value); setTypeError(""); }} className={clsx(field, "[&>option]:bg-slate-900 [&>optgroup]:bg-slate-900")}>
                  {BUILTIN_TYPES.map((t) => <option key={t.value} value={t.value}>{tr(t.label)}</option>)}
                  {/* Cuestionario / Evento solo aparecen si la tarea ya es de ese tipo (vino de Moodle) */}
                  {SYNC_TYPES.filter((t) => t.value === task?.type).map((t) => <option key={t.value} value={t.value}>{tr(t.label)}</option>)}
                  {taskTypes.length > 0 && (
                    <optgroup label={tr("Tus tipos")}>
                      {taskTypes.map((t) => <option key={t.id} value={`c:${t.id}`}>{t.name}</option>)}
                    </optgroup>
                  )}
                  {/* Un tipo propio que ya no existe (borrado en otra ventana) */}
                  {type.startsWith("c:") && !customSelected && <option value={type}>{tr("Otro")}</option>}
                  <option value={NEW_TYPE}>{tr("Otros… (escribir uno nuevo)")}</option>
                </select>
                {customSelected && (
                  <button
                    type="button"
                    onClick={() => removeType(customSelected)}
                    title={tr("Borrar el tipo \"{name}\"", { name: customSelected.name })}
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] text-slate-400 transition hover:border-rose-400/40 hover:text-rose-300"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
            </Label>
          </div>
          {type === NEW_TYPE && (
            <div className="flex gap-2">
              <input
                autoFocus
                value={newType}
                maxLength={30}
                onChange={(e) => setNewType(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void addType(); } }}
                placeholder={tr("Nombre del tipo, p. ej. Prácticas")}
                className={field}
              />
              <button
                type="button"
                onClick={addType}
                disabled={!newType.trim() || typeBusy}
                className="flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-accent/40 bg-accent/10 px-3 text-sm text-accent transition hover:bg-accent/20 disabled:opacity-50"
              >
                <Plus className="h-4 w-4" /> {tr("Añadir")}
              </button>
            </div>
          )}
          {typeError && <p className="-mt-2 text-[12px] text-rose-300">{typeError}</p>}
          <Section
            text={tr("Fecha límite")}
            right={
              <Switch checked={hasDue} onChange={setHasDue} label={tr("Tiene fecha límite")} />
            }
          >
            {hasDue ? (
              <input
                type="datetime-local"
                value={due}
                min="2000-01-01T00:00"
                max="2100-12-31T23:59"
                onChange={(e) => setDue(e.target.value)}
                className={clsx(field, "[color-scheme:dark]")}
              />
            ) : (
              <div className={clsx(field, "flex items-center gap-2 border-dashed text-slate-500")}>
                <CalendarOff className="h-4 w-4 shrink-0" />
                {tr("Sin fecha límite")}
              </div>
            )}
          </Section>
          <Label text={tr("Estado")}>
            <div className="grid grid-cols-3 gap-1 rounded-lg border border-white/10 bg-white/[0.03] p-1">
              {STATUS.map((s) => (
                <button
                  type="button"
                  key={s.key}
                  onClick={() => setStatus(s.key)}
                  className={clsx("h-7 rounded-md text-xs transition", status === s.key ? "bg-accent/15 text-accent" : "text-slate-400 hover:text-slate-200")}
                >
                  {tr(s.label)}
                </button>
              ))}
            </div>
          </Label>
          {status === "IN_PROGRESS" && (
            <Label text={tr("Progreso")}>
              <select value={progress} onChange={(e) => setProgress(Number(e.target.value))} className={clsx(field, "[&>option]:bg-slate-900")}>
                {PROGRESS_STEPS.map((p) => (
                  <option key={p} value={p}>{p}%</option>
                ))}
              </select>
            </Label>
          )}
          <Section
            text={tr("Documento de la tarea (opcional)")}
            right={
              <div className="flex rounded-md border border-white/10 bg-white/[0.03] p-0.5">
                {([["file", tr("Archivo"), FileText], ["link", tr("Enlace web"), Link2]] as const).map(([mode, label, Icon]) => (
                  <button
                    type="button"
                    key={mode}
                    onClick={() => { setDocMode(mode); setError(null); }}
                    className={clsx(
                      "flex h-6 items-center gap-1 rounded px-2 text-[11px] transition",
                      docMode === mode ? "bg-accent/15 text-accent" : "text-slate-400 hover:text-slate-200",
                    )}
                  >
                    <Icon className="h-3 w-3" /> {label}
                  </button>
                ))}
              </div>
            }
          >
            {docMode === "link" ? (
              <div className="relative flex items-center">
                <Link2 className="pointer-events-none absolute left-3 h-4 w-4 text-slate-500" />
                <input
                  type="text"
                  inputMode="url"
                  autoComplete="off"
                  spellCheck={false}
                  value={link}
                  onChange={(e) => setLink(e.target.value)}
                  placeholder="https://… (Google Docs, Moodle, una web…)"
                  className={clsx(field, "pl-9")}
                />
              </div>
            ) : (
            <div className="flex items-center gap-2">
              <div
                className={clsx(field, "flex min-w-0 flex-1 items-center gap-2")}
                title={attachment ?? undefined}
              >
                {attachment ? (
                  <>
                    <FileText className="h-4 w-4 shrink-0 text-sky-300" />
                    <span className="truncate">{fileName(attachment)}</span>
                  </>
                ) : (
                  <span className="text-slate-500">{picking ? tr("Elige el archivo en la ventana de Windows…") : tr("Ningún archivo")}</span>
                )}
              </div>
              {attachment && (
                <button type="button" title={tr("Quitar documento")} onClick={() => setAttachment(null)} className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-white/5 hover:text-rose-300">
                  <X className="h-4 w-4" />
                </button>
              )}
              <button
                type="button"
                onClick={browse}
                disabled={picking}
                className="flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.05] px-3 text-xs text-slate-200 hover:bg-white/10 disabled:opacity-50"
              >
                <FolderOpen className="h-3.5 w-3.5" />
                {picking ? tr("Abriendo…") : tr("Examinar…")}
              </button>
            </div>
            )}
            {!isManual && task?.url && docMode === "file" && (
              <p className="mt-1.5 text-[11px] text-slate-500">{tr("El enlace a Moodle de esta tarea se mantiene.")}</p>
            )}
          </Section>
          {error && <p className="text-xs text-rose-300">{error}</p>}
        </div>
        <footer className="flex justify-end gap-2 border-t border-white/5 px-5 py-3">
          <button type="button" onClick={onClose} className="h-9 rounded-lg px-4 text-sm text-slate-400 hover:bg-white/5">{tr("Cancelar")}</button>
          <button disabled={saving || picking} className="h-9 rounded-lg border border-accent/40 bg-accent/15 px-4 text-sm font-medium text-accent hover:bg-accent/25 disabled:opacity-50">
            {saving ? tr("Guardando…") : editing ? tr("Guardar cambios") : tr("Añadir tarea")}
          </button>
        </footer>
      </form>
    </div>
  );
}

/** Bloque con título y un control a la derecha (div, no label: dentro hay varios botones). */
function Section({ text, right, children }: { text: string; right?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div>
      <div className="mb-1.5 flex min-h-6 items-center justify-between gap-3">
        <span className="text-[11px] font-medium uppercase tracking-wider text-slate-500">{text}</span>
        {right}
      </div>
      {children}
    </div>
  );
}

/** Interruptor con el estilo del panel. */
function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="flex items-center gap-2 text-[11px] text-slate-400 hover:text-slate-200"
    >
      {label}
      <span className={clsx(
        "relative h-4 w-7 rounded-full border transition-colors",
        checked ? "border-accent/50 bg-accent/30" : "border-white/15 bg-white/[0.06]",
      )}>
        <span className={clsx(
          "absolute top-1/2 h-2.5 w-2.5 -translate-y-1/2 rounded-full transition-all",
          checked ? "left-[13px] bg-accent" : "left-[2px] bg-slate-400",
        )} />
      </span>
    </button>
  );
}

function Label({ text, children }: { text: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-[11px] font-medium uppercase tracking-wider text-slate-500">{text}</span>
      {children}
    </label>
  );
}
