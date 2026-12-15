"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import clsx from "clsx";
import { Cloud, Image as ImageIcon, Download, Eye, EyeOff, FolderOpen, Plus, RefreshCw, Trash2, X } from "lucide-react";
import type { MoodleCourse, SettingsDTO, SubjectDTO, UserDTO } from "@/lib/types";
import { Button, Card, Field, Status, api, fieldClass } from "./ui";
import { useDialogs } from "../Dialogs";
import { Avatar } from "../Avatar";
import { tr } from "@/lib/i18n";

type Saved = (s: SettingsDTO) => void;
interface StatusState { ok: boolean | null; text: string }
const idle: StatusState = { ok: true, text: "" };

/* ============================== Moodle ============================== */

export function MoodleSection({ settings, onSaved, onCourses }: { settings: SettingsDTO; onSaved: Saved; onCourses?: (c: MoodleCourse[]) => void }) {
  const [url, setUrl] = useState(settings.moodleUrl);
  const [user, setUser] = useState(settings.moodleUser);
  const [pass, setPass] = useState("");
  const [status, setStatus] = useState<StatusState>(idle);
  const [busy, setBusy] = useState(false);

  async function testAndSave() {
    setBusy(true);
    setStatus({ ok: null, text: tr("Conectando con Moodle…") });
    const t = await api<{ siteName: string; fullname: string; courses: MoodleCourse[] }>("/api/settings/test-moodle", "POST", {
      moodleUrl: url, moodleUser: user, moodlePass: pass || undefined,
    });
    // Se guarda aunque la API falle (puede funcionar en modo navegador); la contraseña va cifrada.
    const s = await api<{ settings: SettingsDTO }>("/api/settings", "PATCH", {
      moodleUrl: url, moodleUser: user, ...(pass ? { moodlePass: pass } : {}),
    });
    setBusy(false);
    if (s.error) return setStatus({ ok: false, text: s.error });
    onSaved(s.settings);
    setPass("");
    if (t.error) return setStatus({ ok: false, text: tr("Guardado, pero la prueba ha fallado: {error}", { error: t.error }) });
    setStatus({ ok: true, text: tr("Conectado como {fullname} en «{siteName}» · {length} cursos", { fullname: t.fullname, siteName: t.siteName, length: t.courses.length }) });
    onCourses?.(t.courses);
  }

  return (
    <Card
      title={tr("Moodle")}
      description={tr("Para traer tus tareas y saber cuáles has entregado. La contraseña se guarda cifrada con tu cuenta de Windows y no sale de este PC salvo para iniciar sesión en tu Moodle.")}
    >
      <Field label={tr("Dirección de tu Moodle")} hint={tr("La de la página de inicio, por ejemplo https://campus.tucentro.cat/moodle")}>
        <input className={fieldClass} value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://…/moodle" spellCheck={false} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label={tr("Usuario de Moodle")}>
          <input className={fieldClass} value={user} onChange={(e) => setUser(e.target.value)} autoComplete="off" spellCheck={false} />
        </Field>
        <Field label={tr("Contraseña de Moodle")} hint={settings.hasMoodlePass ? tr("Ya hay una guardada. Déjalo vacío para mantenerla.") : undefined}>
          <input className={fieldClass} type="password" value={pass} onChange={(e) => setPass(e.target.value)} autoComplete="new-password" placeholder={settings.hasMoodlePass ? "••••••••" : ""} />
        </Field>
      </div>
      <div className="flex items-center gap-3">
        <Button kind="primary" busy={busy} onClick={testAndSave} disabled={!url || !user || (!pass && !settings.hasMoodlePass)}>
          {tr("Probar y guardar")}
        </Button>
        {settings.hasMoodlePass && (
          <Button kind="ghost" onClick={async () => {
            const s = await api<{ settings: SettingsDTO }>("/api/settings", "PATCH", { moodlePass: "" });
            if (s.settings) { onSaved(s.settings); setStatus({ ok: true, text: tr("Contraseña de Moodle borrada") }); }
          }}>{tr("Olvidar contraseña")}</Button>
        )}
      </div>
      <Status {...status} />
    </Card>
  );
}

/* ============================== Calendario ============================== */

export function CalendarSection({ settings, onSaved }: { settings: SettingsDTO; onSaved: Saved }) {
  const [url, setUrl] = useState(settings.calendarUrl);
  const [status, setStatus] = useState<StatusState>(idle);
  const [busy, setBusy] = useState(false);

  async function testAndSave() {
    setBusy(true);
    setStatus({ ok: null, text: tr("Leyendo el calendario…") });
    if (url.trim()) {
      const t = await api<{ events: number; courses: string[] }>("/api/settings/test-calendar", "POST", { url });
      if (t.error) { setBusy(false); return setStatus({ ok: false, text: t.error }); }
      setStatus({ ok: true, text: t.courses.length ? tr("Calendario correcto: {e} eventos de {c} cursos", { e: t.events, c: t.courses.length }) : tr("Calendario correcto: {e} eventos", { e: t.events }) });
    }
    const s = await api<{ settings: SettingsDTO }>("/api/settings", "PATCH", { calendarUrl: url });
    setBusy(false);
    if (s.error) return setStatus({ ok: false, text: s.error });
    onSaved(s.settings);
    if (!url.trim()) setStatus({ ok: true, text: tr("Calendario quitado") });
  }

  return (
    <Card
      title={tr("Calendario")}
      description={<>{tr("En Moodle:")} <b className="font-medium text-slate-300">{tr("Calendario → Importar o exportar calendarios → Exportar calendario")}</b>{tr(", elige «Todos los eventos» y «Personalizado», pulsa")} <b className="font-medium text-slate-300">{tr("Obtener URL del calendario")}</b> {tr("y pega aquí el enlace. También vale un enlace .ics de Google Calendar.")}</>}
    >
      <Field label={tr("Enlace del calendario (.ics)")} hint={tr("Es personal: lleva un código que da acceso a tus eventos. No lo compartas.")}>
        <input className={fieldClass} value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://…/calendar/export_execute.php?…" spellCheck={false} />
      </Field>
      <div className="flex items-center gap-3">
        <Button kind="primary" busy={busy} onClick={testAndSave}>{tr("Probar y guardar")}</Button>
      </div>
      <Status {...status} />
    </Card>
  );
}

/* ============================== Asignaturas ============================== */

export function SubjectsSection({ courses: initialCourses, onChanged, onPending }: {
  courses?: MoodleCourse[];
  onChanged?: () => void;
  /** Cursos marcados que aún no se han añadido (el asistente los añade solo al pulsar "Siguiente"). */
  onPending?: (c: MoodleCourse[]) => void;
}) {
  const [subjects, setSubjects] = useState<SubjectDTO[]>([]);
  const [courses, setCourses] = useState<MoodleCourse[] | null>(initialCourses ?? null);
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [newName, setNewName] = useState("");
  const [status, setStatus] = useState<StatusState>(idle);
  const [busy, setBusy] = useState(false);

  async function reload() {
    const r = await api<{ subjects: SubjectDTO[] }>("/api/subjects", "GET");
    if (r.subjects) setSubjects(r.subjects);
    onChanged?.();
  }
  useEffect(() => { void reload(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (initialCourses) setCourses(initialCourses); }, [initialCourses]);

  const imported = new Set(subjects.map((s) => s.moodleCourseId).filter(Boolean));
  const available = (courses ?? []).filter((c) => !imported.has(c.id));
  useEffect(() => { setPicked(new Set(available.map((c) => c.id))); }, [courses, subjects.length]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { onPending?.(available.filter((c) => picked.has(c.id))); }, [picked, courses, subjects.length]); // eslint-disable-line react-hooks/exhaustive-deps

  async function loadCourses() {
    setBusy(true);
    setStatus({ ok: null, text: tr("Pidiendo tus cursos a Moodle…") });
    const t = await api<{ courses: MoodleCourse[] }>("/api/settings/test-moodle", "POST", {});
    setBusy(false);
    if (t.error) return setStatus({ ok: false, text: t.error });
    setCourses(t.courses);
    setStatus({ ok: true, text: tr("{length} cursos en tu Moodle", { length: t.courses.length }) });
  }

  async function importPicked() {
    setBusy(true);
    const r = await api<{ created: number }>("/api/subjects", "POST", { courses: available.filter((c) => picked.has(c.id)) });
    setBusy(false);
    if (r.error) return setStatus({ ok: false, text: r.error });
    setStatus({ ok: true, text: tr("{created} asignaturas añadidas · buscando sus tareas…", { created: r.created }) });
    await reload();
    // Con asignaturas nuevas ya se pueden importar sus tareas: se sincroniza sin esperar.
    void api("/api/sync", "POST");
  }

  async function addManual() {
    if (!newName.trim()) return;
    const r = await api("/api/subjects", "POST", { code: newName });
    if (r.error) return setStatus({ ok: false, text: r.error });
    setNewName("");
    await reload();
  }

  async function patch(id: string, body: Partial<SubjectDTO>) {
    setSubjects((ss) => ss.map((s) => (s.id === id ? { ...s, ...body } : s)));
    const r = await api(`/api/subjects/${id}`, "PATCH", body);
    if (r.error) { setStatus({ ok: false, text: r.error }); await reload(); } else onChanged?.();
  }

  async function remove(s: SubjectDTO) {
    await api(`/api/subjects/${s.id}`, "DELETE");
    await reload();
  }

  return (
    <Card
      title={tr("Asignaturas")}
      description={tr("Solo se importan las tareas de las asignaturas que tengas aquí (visibles). Puedes traerlas de tus cursos de Moodle o crearlas a mano.")}
    >
      {subjects.length > 0 && (
        <ul className="divide-y divide-white/5 rounded-lg border border-white/10">
          {subjects.map((s) => (
            <li key={s.id} className={clsx("flex items-center gap-3 px-3 py-2", !s.active && "opacity-50")}>
              <input type="color" value={s.color} onChange={(e) => patch(s.id, { color: e.target.value })} className="h-6 w-8 shrink-0" title={tr("Color")} />
              <input
                defaultValue={s.code}
                onBlur={(e) => e.target.value.trim() !== s.code && patch(s.id, { code: e.target.value })}
                className="min-w-0 flex-1 bg-transparent text-sm text-slate-100 focus:outline-none"
                title={s.name}
              />
              {s.moodleCourseId ? <span className="text-[10.5px] text-slate-500">{tr("Moodle")}</span> : <span className="text-[10.5px] text-slate-600">{tr("manual")}</span>}
              <button onClick={() => patch(s.id, { active: !s.active })} title={s.active ? tr("Ocultar (y no importar sus tareas)") : tr("Mostrar")} className="rounded p-1 text-slate-500 hover:bg-white/5 hover:text-slate-200">
                {s.active ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
              </button>
              <button onClick={() => remove(s)} title={tr("Quitar asignatura")} className="rounded p-1 text-slate-500 hover:bg-white/5 hover:text-rose-300">
                <Trash2 className="h-4 w-4" />
              </button>
            </li>
          ))}
        </ul>
      )}

      {courses === null ? (
        <Button busy={busy} onClick={loadCourses}>{tr("Traer mis cursos de Moodle")}</Button>
      ) : available.length > 0 ? (
        <div className="space-y-2">
          <p className="text-[12px] text-slate-400">{tr("Cursos de Moodle que aún no tienes. Desmarca los que no hagas:")}</p>
          <ul className="thin-scroll max-h-56 space-y-1 overflow-y-auto rounded-lg border border-white/10 p-2">
            {available.map((c) => (
              <li key={c.id}>
                <label className="flex cursor-pointer items-center gap-2 rounded px-2 py-1 text-[13px] text-slate-200 hover:bg-white/[0.04]">
                  <input
                    type="checkbox"
                    checked={picked.has(c.id)}
                    onChange={() => setPicked((p) => { const n = new Set(p); if (n.has(c.id)) n.delete(c.id); else n.add(c.id); return n; })}
                    className="accent-[var(--accent)]"
                  />
                  <span className="truncate">{c.fullname}</span>
                </label>
              </li>
            ))}
          </ul>
          <Button kind="primary" busy={busy} onClick={importPicked} disabled={!picked.size}>Añadir {picked.size} asignaturas</Button>
        </div>
      ) : (
        <p className="text-[12px] text-slate-500">{tr("Ya tienes todos tus cursos de Moodle.")}</p>
      )}

      <div className="flex gap-2">
        <input className={fieldClass} value={newName} onChange={(e) => setNewName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && addManual()} placeholder={tr("Añadir una asignatura a mano…")} />
        <Button onClick={addManual} disabled={!newName.trim()}><Plus className="h-4 w-4" /> {tr("Añadir")}</Button>
      </div>
      <Status {...status} />
    </Card>
  );
}

/* ============================== Preferencias ============================== */

const INTERVAL_LABEL: Record<number, string> = {
  0: "Solo cuando pulse «Sincronizar ahora»", 15: "Cada 15 minutos", 30: "Cada 30 minutos", 60: "Cada hora",
  120: "Cada 2 horas", 240: "Cada 4 horas", 720: "Cada 12 horas", 1440: "Una vez al día",
};

export function PreferencesSection({ settings, onSaved }: { settings: SettingsDTO; onSaved: Saved }) {
  const [every, setEvery] = useState(settings.syncEveryMin);
  const [from, setFrom] = useState(settings.createFrom ? toDay(settings.createFrom) : "");
  const [vault, setVault] = useState(settings.vaultPath);
  const [login, setLogin] = useState(settings.launchAtLogin);
  const [status, setStatus] = useState<StatusState>(idle);
  const [busy, setBusy] = useState(false);

  async function save() {
    setBusy(true);
    const s = await api<{ settings: SettingsDTO }>("/api/settings", "PATCH", {
      syncEveryMin: every, createFrom: from || null, vaultPath: vault, ...(settings.isDesktop ? { launchAtLogin: login } : {}),
    });
    setBusy(false);
    if (s.error) return setStatus({ ok: false, text: s.error });
    onSaved(s.settings);
    setStatus({ ok: true, text: tr("Preferencias guardadas") });
  }

  async function browseVault() {
    const r = await api<{ path: string | null }>("/api/pick-file", "POST", { folder: true, initial: vault || null });
    if (r.path) setVault(r.path);
  }

  return (
    <Card title={tr("Preferencias")}>
      <div className="grid grid-cols-2 gap-3">
        <Field label={tr("Sincronización automática")}>
          <select className={clsx(fieldClass, "[&>option]:bg-slate-900")} value={every} onChange={(e) => setEvery(Number(e.target.value))}>
            {Object.entries(INTERVAL_LABEL).map(([v, l]) => <option key={v} value={v}>{tr(l)}</option>)}
          </select>
        </Field>
        <Field label={tr("Importar entregas desde")} hint={tr("Las entregas anteriores a este día no se añaden. Vacío = todas.")}>
          <input type="date" className={clsx(fieldClass, "[color-scheme:dark]")} value={from} onChange={(e) => setFrom(e.target.value)} />
        </Field>
      </div>
      <Field label={tr("Bóveda de Obsidian (opcional)")} hint={tr("Si eliges una, tus Apuntes se guardan también como .md en su carpeta «Apuntes».")}>
        <div className="flex gap-2">
          <input className={fieldClass} value={vault} onChange={(e) => setVault(e.target.value)} placeholder={tr("Sin Obsidian")} spellCheck={false} />
          {vault && <Button kind="ghost" onClick={() => setVault("")} title={tr("Quitar")}><X className="h-4 w-4" /></Button>}
          <Button onClick={browseVault}><FolderOpen className="h-4 w-4" /> {tr("Elegir…")}</Button>
        </div>
      </Field>
      {settings.isDesktop && (
        <label className="flex cursor-pointer items-center gap-3 text-sm text-slate-200">
          <input type="checkbox" checked={login} onChange={(e) => setLogin(e.target.checked)} className="h-4 w-4 accent-[var(--accent)]" />
          {tr("Abrir Panel Grado al iniciar Windows (en la bandeja, para que sincronice)")}
        </label>
      )}
      <div className="flex items-center gap-3">
        <Button kind="primary" busy={busy} onClick={save}>{tr("Guardar preferencias")}</Button>
      </div>
      <Status {...status} />
    </Card>
  );
}

function toDay(iso: string) {
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/* ============================== Cuenta ============================== */

export function AccountSection({ user }: { user: UserDTO }) {
  const [name, setName] = useState(user.displayName);
  const [course, setCourse] = useState(user.course);
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [status, setStatus] = useState<StatusState>(idle);
  const [busy, setBusy] = useState(false);
  const [avatar, setAvatar] = useState(user.avatar ?? null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const router = useRouter();

  async function uploadPhoto(file: File) {
    setPhotoBusy(true);
    const res = await fetch("/api/avatar", { method: "POST", headers: { "Content-Type": file.type }, body: file }).catch(() => null);
    const json = await res?.json().catch(() => null);
    setPhotoBusy(false);
    if (!res?.ok) return setStatus({ ok: false, text: json?.error ? tr(json.error) : tr("No se pudo subir la foto") });
    setAvatar(`/api/avatar?u=${encodeURIComponent(user.username)}&v=${Date.now()}`);
    setStatus({ ok: true, text: tr("Foto de perfil actualizada") });
    router.refresh(); // la barra lateral también la muestra
  }

  async function removePhoto() {
    await api("/api/avatar", "DELETE");
    setAvatar(null);
    router.refresh();
  }

  async function save() {
    setBusy(true);
    const r = await api("/api/auth/me", "PATCH", { displayName: name, course, ...(next ? { currentPassword: current, newPassword: next } : {}) });
    setBusy(false);
    if (r.error) return setStatus({ ok: false, text: r.error });
    setCurrent(""); setNext("");
    setStatus({ ok: true, text: tr("Cuenta actualizada") });
  }

  return (
    <Card title={tr("Tu cuenta")} description={tr("Usuario: {username}", { username: user.username })}>
      <div className="flex items-center gap-4">
        <Avatar name={name || user.displayName} src={avatar} className="h-16 w-16 shrink-0 text-2xl" />
        <div className="flex flex-wrap gap-2">
          <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/avif" className="hidden"
            onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ""; if (file) void uploadPhoto(file); }} />
          <Button busy={photoBusy} onClick={() => fileRef.current?.click()}><ImageIcon className="h-4 w-4" /> {avatar ? tr("Cambiar foto…") : tr("Poner foto de perfil…")}</Button>
          {avatar && <Button kind="ghost" onClick={removePhoto}><Trash2 className="h-4 w-4" /> {tr("Quitar foto")}</Button>}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label={tr("Nombre")}><input className={fieldClass} value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Field label={tr("Curso (opcional)")}><input className={fieldClass} value={course} onChange={(e) => setCourse(e.target.value)} placeholder={tr("CFGS ASIX · 1r")} /></Field>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label={tr("Contraseña actual")}><input className={fieldClass} type="password" value={current} onChange={(e) => setCurrent(e.target.value)} autoComplete="current-password" /></Field>
        <Field label={tr("Contraseña nueva")} hint={tr("Déjalas vacías para no cambiarla.")}><input className={fieldClass} type="password" value={next} onChange={(e) => setNext(e.target.value)} autoComplete="new-password" /></Field>
      </div>
      <Button kind="primary" busy={busy} onClick={save}>{tr("Guardar cuenta")}</Button>
      <Status {...status} />
    </Card>
  );
}

/* ============================== Desinstalar ============================== */

export function UninstallSection({ settings }: { settings: SettingsDTO }) {
  const { confirm } = useDialogs();
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<StatusState>(idle);
  const [busy, setBusy] = useState(false);

  async function uninstall(deleteData: boolean) {
    const ok = await confirm(
      deleteData
        ? {
            title: tr("¿Desinstalación completa?"),
            message: tr("Se quitará la app y se BORRARÁN todos los datos de este PC: cuentas, tareas, apuntes, colores y conexiones con Moodle. No se puede deshacer. (Las copias de tus apuntes en Obsidian no se tocan.)"),
            confirmLabel: tr("Desinstalar y borrar todo"),
            danger: true,
          }
        : {
            title: tr("¿Desinstalar Panel Grado?"),
            message: tr("Se quitará la app pero tus datos se quedan guardados en este PC: si la vuelves a instalar, lo tendrás todo como ahora."),
            confirmLabel: tr("Desinstalar"),
            danger: true,
          },
    );
    if (!ok) return;
    setBusy(true);
    setStatus({ ok: null, text: tr("Abriendo el desinstalador de Windows… La app se cerrará.") });
    const r = await api("/api/uninstall", "POST", { deleteData });
    if (r.error) {
      setBusy(false);
      setStatus({ ok: false, text: r.error });
    }
  }

  return (
    <Card
      title={tr("Desinstalar")}
      description={tr("Quita Panel Grado de este PC. Puedes conservar tus datos (por si lo reinstalas) o hacer una desinstalación completa que lo borra todo.")}
    >
      {!settings.canUninstall ? (
        <p className="text-[12px] text-slate-500">{tr("Solo disponible en la app instalada.")}</p>
      ) : !open ? (
        <Button kind="danger" onClick={() => setOpen(true)}>{tr("Desinstalar Panel Grado…")}</Button>
      ) : (
        <div className="space-y-2">
          <button
            disabled={busy}
            onClick={() => uninstall(false)}
            className="w-full rounded-lg border border-white/10 bg-white/[0.04] px-4 py-3 text-left transition hover:bg-white/[0.08] disabled:opacity-50"
          >
            <span className="block text-sm text-slate-100">{tr("Desinstalar y conservar mis datos")}</span>
            <span className="block text-[12px] text-slate-400">{tr("Si vuelves a instalarla, lo tendrás todo como ahora.")}</span>
          </button>
          <button
            disabled={busy}
            onClick={() => uninstall(true)}
            className="w-full rounded-lg border border-rose-400/30 bg-rose-500/10 px-4 py-3 text-left transition hover:bg-rose-500/20 disabled:opacity-50"
          >
            <span className="block text-sm text-rose-200">{tr("Desinstalación completa (borrar todo)")}</span>
            <span className="block text-[12px] text-rose-300/70">{tr("Borra cuentas, tareas, apuntes y ajustes de todos los usuarios de este PC.")}</span>
          </button>
          <Button kind="ghost" disabled={busy} onClick={() => setOpen(false)}>{tr("Cancelar")}</Button>
        </div>
      )}
      <Status {...status} />
    </Card>
  );
}

/* ============================== Actualizaciones ============================== */

interface UpdateInfo {
  status: "idle" | "checking" | "none" | "available" | "downloaded" | "error" | "unsupported";
  version: string;
  percent: number;
  error: string;
  checkedAt: string;
}

export function UpdatesSection() {
  const [current, setCurrent] = useState("");
  const [u, setU] = useState<UpdateInfo | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  async function load() {
    const r = await api<{ current: string; update: UpdateInfo }>("/api/update", "GET");
    if (r.update) { setU(r.update); setCurrent(r.current); }
  }
  useEffect(() => { void load(); }, []);
  // Mientras busca o descarga, se va mirando el estado
  useEffect(() => {
    if (u?.status !== "checking" && u?.status !== "available") return;
    const t = setInterval(load, 1000);
    return () => clearInterval(t);
  }, [u?.status]);

  async function act(action: "check" | "install") {
    setBusy(true);
    setErr("");
    const r = await api<{ update: UpdateInfo }>("/api/update", "POST", { action });
    setBusy(false);
    if (r.error) return setErr(r.error);
    if (r.update) setU(r.update);
  }

  const st = u?.status;
  const text =
    st === "unsupported" ? tr("Solo funcionan en la app instalada.")
    : st === "checking" ? tr("Buscando actualizaciones…")
    : st === "none" ? tr("Tienes la última versión.")
    : st === "available" ? tr("Descargando la versión {v0}… {v1} %", { v0: u!.version, v1: u!.percent })
    : st === "downloaded" ? tr("La versión {v0} está lista para instalar.", { v0: u!.version })
    : st === "error" ? u!.error
    : "";

  return (
    <Card title={tr("Actualizaciones")} description={<>{tr("Versión instalada:")} <span className="text-slate-200">{current || "…"}</span>. {tr("La app busca versiones nuevas sola al abrirse y cada 6 horas.")}</>}>
      {st === "available" && (
        <div className="h-1.5 overflow-hidden rounded-full bg-white/[0.06]">
          <div className="h-full rounded-full bg-accent transition-[width] duration-500" style={{ width: `${u!.percent}%` }} />
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        {st === "downloaded" ? (
          <Button kind="primary" busy={busy} onClick={() => act("install")}><Download className="h-4 w-4" /> {tr("Reiniciar y actualizar")}</Button>
        ) : (
          <Button busy={busy || st === "checking" || st === "available"} disabled={st === "unsupported"} onClick={() => act("check")}>
            <RefreshCw className="h-4 w-4" /> {tr("Buscar actualizaciones")}
          </Button>
        )}
      </div>
      <Status ok={err || st === "error" ? false : st === "checking" || st === "available" ? null : true} text={err || text} />
    </Card>
  );
}

/* ============================== Nube (varios dispositivos) ============================== */

interface CloudInfo { available: boolean; enabled: boolean; url: string | null }

/**
 * Usar la misma cuenta en varios PC: la base de datos pasa a la nube (Turso, gratis).
 * `newDevice` = desde el asistente de un PC recién instalado (no hay nada que subir).
 */
export function CloudSection({ newDevice }: { newDevice?: boolean }) {
  const { confirm } = useDialogs();
  const [info, setInfo] = useState<CloudInfo | null>(null);
  const [url, setUrl] = useState("");
  const [token, setToken] = useState("");
  const [found, setFound] = useState<number | null>(null);
  const [status, setStatus] = useState<StatusState>(idle);
  const [busy, setBusy] = useState(false);

  useEffect(() => { void api<CloudInfo>("/api/cloud", "GET").then((r) => { if (!r.error) setInfo(r); }); }, []);
  useEffect(() => setFound(null), [url, token]);

  async function test() {
    setBusy(true);
    setStatus({ ok: null, text: tr("Conectando con la nube…") });
    const r = await api<{ users: number; ms: number }>("/api/cloud", "POST", { action: "test", url, token });
    setBusy(false);
    if (r.error) return setStatus({ ok: false, text: r.error });
    setFound(r.users);
    setStatus({ ok: true, text: r.users ? tr("Conectado · la nube ya tiene {n} cuenta(s)", { n: r.users }) : tr("Conectado · la nube está vacía") });
  }

  async function enable(upload: boolean) {
    const ok = await confirm(upload
      ? { title: tr("¿Subir tus datos a la nube?"), message: tr("Se copiarán las cuentas, tareas, apuntes, notas y ajustes de este PC a la nube y la app se reiniciará usándola. Los datos de este PC no se borran (quedan como copia)."), confirmLabel: tr("Subir y activar") }
      : { title: tr("¿Usar los datos de la nube?"), message: newDevice ? tr("La app se reiniciará y podrás entrar con tu cuenta de siempre.") : tr("Este PC pasará a usar los datos de la nube y la app se reiniciará. Lo que hay ahora en este PC no se borra, pero dejarás de verlo mientras uses la nube."), confirmLabel: tr("Activar") });
    if (!ok) return;
    setBusy(true);
    setStatus({ ok: null, text: upload ? tr("Subiendo tus datos… (puede tardar un poco)") : tr("Activando…") });
    const r = await api<{ copied: Record<string, number> | null }>("/api/cloud", "POST", { action: "enable", url, token, upload });
    if (r.error) { setBusy(false); return setStatus({ ok: false, text: r.error }); }
    setStatus({ ok: null, text: tr("Listo. Reiniciando la app…") });
  }

  async function disable() {
    const ok = await confirm({ title: tr("¿Dejar de usar la nube?"), message: tr("Este PC volverá a usar sus propios datos, que pueden estar desactualizados. Los de la nube no se borran."), confirmLabel: tr("Dejar de usarla"), danger: true });
    if (!ok) return;
    setBusy(true);
    await api("/api/cloud", "POST", { action: "disable" });
    setStatus({ ok: null, text: tr("Reiniciando la app…") });
  }

  return (
    <Card
      title={tr("Sincronizar entre dispositivos")}
      description={tr("Guarda tus datos en una base de datos en la nube (Turso, gratis) para entrar con la misma cuenta desde varios PC. La contraseña de Moodle y la carpeta de Obsidian se quedan en cada PC.")}
    >
      {!info ? null : !info.available ? (
        <p className="text-[12px] text-slate-500">{tr("Solo disponible en la app instalada.")}</p>
      ) : info.enabled ? (
        <>
          <p className="flex items-center gap-2 text-sm text-emerald-300"><Cloud className="h-4 w-4" /> {tr("Conectado a la nube: {url}", { url: (info.url ?? "").replace(/^.*:\/\//, "") })}</p>
          <Button kind="ghost" busy={busy} onClick={disable}>{tr("Dejar de usar la nube…")}</Button>
        </>
      ) : (
        <>
          <ol className="list-decimal space-y-0.5 pl-5 text-[12px] text-slate-400">
            <li>{tr("Crea una cuenta gratis en app.turso.tech y una base de datos.")}</li>
            <li>{tr("Copia su dirección (libsql://…) y crea un token de lectura y escritura.")}</li>
            <li>{tr("Pégalos aquí. En los demás PC, pon los mismos.")}</li>
          </ol>
          <Field label={tr("Dirección de la base de datos")}>
            <input className={fieldClass} value={url} onChange={(e) => setUrl(e.target.value)} placeholder="libsql://panel-grado-….turso.io" spellCheck={false} />
          </Field>
          <Field label={tr("Token de acceso")} hint={tr("Se guarda cifrado con tu cuenta de Windows, solo en este PC.")}>
            <input className={fieldClass} type="password" value={token} onChange={(e) => setToken(e.target.value)} autoComplete="off" spellCheck={false} />
          </Field>
          <div className="flex flex-wrap items-center gap-2">
            <Button busy={busy && found === null} onClick={test} disabled={!url || !token}>{tr("Probar conexión")}</Button>
            {found === 0 && !newDevice && <Button kind="primary" busy={busy} onClick={() => enable(true)}><Cloud className="h-4 w-4" /> {tr("Subir mis datos y activar")}</Button>}
            {found !== null && (found > 0 || newDevice) && <Button kind="primary" busy={busy} onClick={() => enable(false)}><Cloud className="h-4 w-4" /> {tr("Usar la nube")}</Button>}
          </div>
        </>
      )}
      <Status {...status} />
    </Card>
  );
}
