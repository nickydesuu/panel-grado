"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarDays, Palette, Search, Sparkles } from "lucide-react";
import type { DashboardData, NoteDTO, SubjectDTO, TaskDTO, TaskStatus, TaskTypeDTO, NotificationDTO, ClassNoteDTO } from "@/lib/types";
import { daysBetween, dayKey, fmt } from "@/lib/format";
import { Sidebar, type NavKey } from "./Sidebar";
import { KpiRing } from "./KpiRing";
import { WorkloadChart } from "./WorkloadChart";
import { SubjectDonut } from "./SubjectDonut";
import { TaskBoard } from "./TaskBoard";
import { MiniCalendar } from "./MiniCalendar";
import { SubjectList } from "./SubjectList";
import { BigCalendar } from "./BigCalendar";
import { NotesView } from "./NotesView";
import { SettingsView } from "./SettingsView";
import { TaskForm, type TaskFormValues } from "./TaskForm";
import { GradesView } from "./GradesView";
import { ClassesView } from "./ClassesView";
import { NotificationsView } from "./NotificationsView";
import { ThemeSettings } from "./ThemeSettings";
import { useTheme } from "./ThemeProvider";
import { useDialogs } from "./Dialogs";
import { tr } from "@/lib/i18n";

export function Dashboard({ data }: { data: DashboardData }) {
  const { now } = data;
  const { theme } = useTheme();
  const { toast } = useDialogs();
  const [allTasks, setTasks] = useState<TaskDTO[]>(data.tasks);
  const [allSubjects, setSubjects] = useState<SubjectDTO[]>(data.subjects);
  const [taskTypes, setTaskTypes] = useState<TaskTypeDTO[]>(data.taskTypes);
  const [notifications, setNotifications] = useState<NotificationDTO[]>(data.notifications);
  const [timetable, setTimetable] = useState(data.timetable);
  const [classNotes, setClassNotes] = useState<ClassNoteDTO[]>(data.classNotes);
  // Las notas solo se cargan al abrir el panel: así el refresco automático no pisa lo que estás escribiendo.
  const [notes, setNotes] = useState<NoteDTO[]>(data.notes);
  const [query, setQuery] = useState("");
  const [view, setView] = useState<NavKey>("dashboard"); // "dashboard" | "calendario" (menú de la izquierda)
  // Formulario: null = cerrado; { task } = editar esa tarea; { day? } = nueva tarea (opcionalmente en ese día)
  const [form, setForm] = useState<null | { task?: TaskDTO; day?: string }>(null);
  const [showColors, setShowColors] = useState(false);
  const saveTimers = useRef(new Map<string, ReturnType<typeof setTimeout>>());

  // Refresco automático: cada 5 min y al volver a la ventana, para ver las entregas que añade la sincronización.
  const router = useRouter();
  useEffect(() => {
    let last = Date.now();
    const refresh = () => {
      if (document.hidden || Date.now() - last < 60_000) return;
      last = Date.now();
      router.refresh();
    };
    const timer = setInterval(() => { last = 0; refresh(); }, 2 * 60_000); // cada 2 min (también trae lo sincronizado desde otros PC)
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [router]);

  // Tras "Sincronizar ahora" (o el refresco automático) el servidor manda datos nuevos.
  useEffect(() => setTasks(data.tasks), [data.tasks]);
  useEffect(() => setSubjects(data.subjects), [data.subjects]);
  useEffect(() => setTaskTypes(data.taskTypes), [data.taskTypes]);
  useEffect(() => setNotifications(data.notifications), [data.notifications]);
  useEffect(() => setTimetable(data.timetable), [data.timetable]);
  useEffect(() => setClassNotes(data.classNotes), [data.classNotes]);

  // Solo asignaturas activas; las tareas toman el color actual de su asignatura.
  const subjectById = useMemo(() => new Map(allSubjects.map((s) => [s.id, s])), [allSubjects]);
  const activeSubjects = useMemo(() => allSubjects.filter((s) => s.active), [allSubjects]);
  const tasks = useMemo(
    () =>
      allTasks
        .filter((t) => !t.subject || subjectById.get(t.subject.id)?.active !== false)
        .map((t) => (t.subject ? { ...t, subject: { ...t.subject, color: subjectById.get(t.subject.id)?.color ?? t.subject.color } } : t)),
    [allTasks, subjectById],
  );

  /** Tarea tal y como la devuelve la API → formato de la interfaz. */
  type ApiTask = Omit<TaskDTO, "subject" | "status"> & { status: string; subjectId: string | null };
  function toDTO(t: ApiTask): TaskDTO {
    const s = t.subjectId ? subjectById.get(t.subjectId) : undefined;
    return {
      id: t.id, title: t.title, type: t.type, status: t.status as TaskStatus, progress: t.progress,
      attachment: t.attachment, dueAt: t.dueAt, url: t.url, source: t.source, completedAt: t.completedAt, moodleId: t.moodleId,
      subject: s ? { id: s.id, code: s.code, color: s.color } : null,
    };
  }

  /** Crear (sin id) o editar (con id) una tarea desde el formulario. */
  async function saveTask(values: TaskFormValues, id?: string): Promise<string | null> {
    const res = await fetch(id ? `/api/tasks/${id}` : "/api/tasks", {
      method: id ? "PATCH" : "POST",
      body: JSON.stringify(values),
    }).catch(() => null);
    const json = await res?.json().catch(() => null);
    if (!res?.ok) return json?.error ? tr(json.error) : tr("No se pudo guardar");
    const saved = toDTO(json.task);
    setTasks((ts) => (id ? ts.map((t) => (t.id === id ? saved : t)) : [...ts, saved]));
    return null;
  }

  async function setProgress(id: string, progress: number) {
    const prev = allTasks;
    setTasks((ts) => ts.map((t) => (t.id === id ? { ...t, progress } : t)));
    const res = await fetch(`/api/tasks/${id}`, { method: "PATCH", body: JSON.stringify({ progress }) }).catch(() => null);
    if (!res?.ok) setTasks(prev);
  }

  async function openDoc(id: string) {
    const res = await fetch(`/api/tasks/${id}/open`, { method: "POST" }).catch(() => null);
    if (!res?.ok) {
      const json = await res?.json().catch(() => null);
      toast(json?.error ? tr(json.error) : tr("No se pudo abrir el documento"), "error");
    }
  }

  async function openClaudeApp() {
    const res = await fetch("/api/open-claude", { method: "POST" }).catch(() => null);
    if (!res?.ok) toast(tr("No se pudo abrir la app de Claude"), "error");
  }

  async function deleteTask(id: string) {
    const prev = allTasks;
    setTasks((ts) => ts.filter((t) => t.id !== id));
    const res = await fetch(`/api/tasks/${id}`, { method: "DELETE" }).catch(() => null);
    if (res?.ok) toast(tr("Tarea borrada"), "success");
    else {
      setTasks(prev);
      toast(tr("No se pudo borrar la tarea"), "error");
    }
  }

  // Cambios de asignatura (color / visible): al instante en pantalla, guardado con un pequeño retraso.
  function updateSubject(id: string, patch: { color?: string; active?: boolean }) {
    setSubjects((ss) => ss.map((s) => (s.id === id ? { ...s, ...patch } : s)));
    const key = `${id}:${Object.keys(patch).join()}`;
    clearTimeout(saveTimers.current.get(key));
    saveTimers.current.set(
      key,
      setTimeout(() => fetch(`/api/subjects/${id}`, { method: "PATCH", body: JSON.stringify(patch) }), 350),
    );
  }


  async function setStatus(id: string, status: TaskStatus) {
    const prev = allTasks;
    setTasks((ts) => ts.map((t) => (t.id === id ? { ...t, status, progress: 0, completedAt: status === "SUBMITTED" ? new Date().toISOString() : null } : t)));
    const res = await fetch(`/api/tasks/${id}`, { method: "PATCH", body: JSON.stringify({ status }) }).catch(() => null);
    if (!res?.ok) setTasks(prev);
  }

  // Progreso por asignatura calculado en vivo (se actualiza al marcar tareas)
  const subjects = useMemo(
    () =>
      activeSubjects.map((s) => {
        const own = tasks.filter((t) => t.subject?.id === s.id);
        return { ...s, total: own.length, done: own.filter((t) => t.status === "SUBMITTED").length };
      }),
    [activeSubjects, tasks],
  );

  const kpi = useMemo(() => {
    const open = tasks.filter((t) => t.status !== "SUBMITTED");
    const done = tasks.filter((t) => t.status === "SUBMITTED");
    const overdue = open.filter((t) => t.dueAt && t.dueAt < now).length;
    const month = dayKey(now).slice(0, 7);
    const doneMonth = done.filter((t) => t.completedAt && dayKey(t.completedAt).startsWith(month)).length;
    const dueMonth = tasks.filter((t) => t.dueAt && dayKey(t.dueAt).startsWith(month)).length;
    const next = open.filter((t) => t.dueAt && t.dueAt >= now).sort((a, b) => a.dueAt!.localeCompare(b.dueAt!))[0];
    const nextDays = next ? daysBetween(now, next.dueAt!) : null;
    return {
      open: open.length,
      overdue,
      doneMonth,
      dueMonth,
      next,
      nextDays,
      global: tasks.length ? done.length / tasks.length : 0,
      done: done.length,
    };
  }, [tasks, now]);

  const isDemo = tasks.some((t) => t.source === "DEMO");

  return (
    <div className="flex h-[calc(100vh-var(--tb))] gap-3 overflow-hidden p-3 text-slate-200">
      <Sidebar data={data} tasks={tasks} subjectCount={activeSubjects.length} active={view} onNavigate={setView} unread={notifications.filter((n) => !n.read).length} />

      <main className="flex min-w-0 flex-1 flex-col gap-3">
        {/* Cabecera */}
        <header className="glass flex h-16 shrink-0 items-center gap-6 px-6">
          <div className="min-w-0">
            <h1 className="text-xl font-light tracking-wide text-white">{({ clases: tr("Clases"), calendario: tr("Calendario"), apuntes: tr("Apuntes"), notas: tr("Notas"), avisos: tr("Notificaciones"), ajustes: tr("Ajustes"), dashboard: tr("Dashboard") } as const)[view]}</h1>
            <p className="text-xs text-slate-400">
              {({ clases: tr("Tu horario y avisos de clase"), calendario: tr("Todas las entregas del mes"), apuntes: tr("Tus apuntes por asignatura"), notas: tr("Entregas y calificaciones de Moodle"), avisos: tr("Avisos de Moodle y del panel"), ajustes: tr("Conexiones, asignaturas y preferencias"), dashboard: tr("Resumen del día") } as const)[view]}{isDemo && <span className="ml-2 rounded bg-amber-400/10 px-1.5 py-0.5 text-[10px] uppercase tracking-wider text-amber-300">{tr("datos demo")}</span>}
            </p>
          </div>
          <label className="relative ml-6 flex max-w-md flex-1 items-center">
            <Search className="absolute left-3 h-4 w-4 text-slate-500" strokeWidth={1.5} />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={tr("Buscar tareas, asignaturas…")}
              className="h-9 w-full rounded-lg border border-white/10 bg-white/[0.04] pl-9 pr-3 text-sm text-slate-100 placeholder:text-slate-500 focus:border-accent/40 focus:outline-none focus:ring-2 focus:ring-accent/10"
            />
          </label>
          <div className="ml-auto flex items-center gap-2 rounded-lg border border-white/10 bg-white/[0.04] px-3 py-2 text-sm font-light text-slate-300">
            <CalendarDays className="h-4 w-4 text-accent" strokeWidth={1.5} />
            <span className="first-letter:uppercase">{fmt(now, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}</span>
          </div>
          <button
            onClick={openClaudeApp}
            title={tr("Abrir la app de Claude")}
            className="flex h-9 items-center gap-2 rounded-lg border border-[#d97757]/40 bg-[#d97757]/10 px-3 text-sm font-light text-[#f0b49d] transition hover:bg-[#d97757]/20 hover:text-white"
          >
            <Sparkles className="h-4 w-4" strokeWidth={1.5} />
            {tr("Claude")}
          </button>
          <button
            onClick={() => setShowColors(true)}
            title={tr("Personalización: colores, fondo y tamaño")}
            className="flex h-9 items-center gap-2 rounded-lg border border-white/10 bg-white/[0.04] px-3 text-sm font-light text-slate-300 transition hover:border-accent/40 hover:text-white"
          >
            <Palette className="h-4 w-4 text-accent" strokeWidth={1.5} />
            {tr("Personalización")}
          </button>
        </header>

        {view === "clases" ? (
          <ClassesView timetable={timetable} setTimetable={setTimetable} notes={classNotes} setNotes={setClassNotes} subjects={activeSubjects} now={now} />
        ) : view === "notas" ? (
          <GradesView grades={data.grades} subjects={activeSubjects} query={query} />
        ) : view === "avisos" ? (
          <NotificationsView items={notifications} setItems={setNotifications} now={now} query={query} />
        ) : view === "ajustes" ? (
          <SettingsView user={data.user} settings={data.settings} />
        ) : view === "apuntes" ? (
          <NotesView notes={notes} setNotes={setNotes} subjects={activeSubjects} query={query} vaultEnabled={data.config.vault} />
        ) : view === "calendario" ? (
          <BigCalendar
            tasks={tasks}
            subjects={activeSubjects}
            now={now}
            query={query}
            onEdit={(t) => setForm({ task: t })}
            onNew={(day) => setForm({ day })}
            onOpenDoc={openDoc}
          />
        ) : (
        <>
        {/* KPIs circulares */}
        <section className="grid shrink-0 grid-cols-4 gap-3">
          <KpiRing
            value={String(kpi.open)}
            progress={tasks.length ? kpi.open / tasks.length : 0}
            color={theme.kpiPending}
            label={tr("Tareas pendientes")}
            sub={kpi.overdue ? <span className="text-rose-300">{tr(kpi.overdue > 1 ? "{n} vencidas" : "{n} vencida", { n: kpi.overdue })}</span> : tr("Todo al día")}
          />
          <KpiRing
            value={String(kpi.doneMonth)}
            progress={kpi.dueMonth ? kpi.doneMonth / kpi.dueMonth : 0}
            color={theme.kpiDone}
            label={tr("Completadas este mes")}
            sub={tr("de {n} con fecha en {mes}", { n: kpi.dueMonth, mes: fmt(now, { month: "long" }) })}
          />
          <KpiRing
            value={kpi.nextDays === null ? "–" : String(kpi.nextDays)}
            unit={kpi.nextDays === null ? undefined : "d"}
            progress={kpi.nextDays === null ? 0 : 1 - Math.min(kpi.nextDays, 14) / 14}
            color={theme.kpiNext}
            label={kpi.nextDays === 0 ? tr("Entrega hoy") : tr("Próxima entrega")}
            sub={kpi.next ? `${kpi.next.subject?.code ?? ""} · ${kpi.next.title}` : tr("Sin entregas próximas")}
          />
          <KpiRing
            value={String(Math.round(kpi.global * 100))}
            unit="%"
            progress={kpi.global}
            color={theme.kpiGlobal}
            label={tr("Progreso global del curso")}
            sub={tr("{done} de {length} tareas entregadas", { done: kpi.done, length: tasks.length })}
          />
        </section>

        {/* Bento grid de 3 columnas */}
        <section className="grid min-h-0 flex-1 grid-cols-[1fr_1.3fr_1fr] gap-3">
          <div className="flex min-h-0 flex-col gap-3">
            <WorkloadChart tasks={tasks} now={now} className="flex-[1.15]" />
            <SubjectDonut subjects={subjects} className="flex-1" />
          </div>
          <TaskBoard grades={data.grades} taskTypes={taskTypes} tasks={tasks} now={now} query={query} onStatus={setStatus} onProgress={setProgress} onAdd={() => setForm({})} onEdit={(t) => setForm({ task: t })} onDelete={deleteTask} onOpenDoc={openDoc} />
          <div className="flex min-h-0 flex-col gap-3">
            <MiniCalendar tasks={tasks} now={now} />
            <SubjectList subjects={subjects} tasks={tasks} now={now} className="flex-1" onAddSubjects={() => setView("ajustes")} />
          </div>
        </section>
        </>
        )}
      </main>

      {form && (
        <TaskForm
          key={form.task?.id ?? `new-${form.day ?? ""}`}
          subjects={activeSubjects}
          taskTypes={taskTypes}
          onTaskTypes={(t) => {
            // Si se borra un tipo, sus tareas pasan a "Tarea" (igual que en el servidor)
            const gone = taskTypes.filter((x) => !t.some((y) => y.id === x.id)).map((x) => `c:${x.id}`);
            if (gone.length) setTasks((ts) => ts.map((x) => (gone.includes(x.type) ? { ...x, type: "assign" } : x)));
            setTaskTypes(t);
          }}
          task={form.task}
          defaultDay={form.day}
          onClose={() => setForm(null)}
          onSubmit={(v) => saveTask(v, form.task?.id)}
        />
      )}
      {showColors && <ThemeSettings subjects={allSubjects} onClose={() => setShowColors(false)} onSubject={updateSubject} />}
    </div>
  );
}
