"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import clsx from "clsx";
import { Check, Gem, Loader2, NotebookPen, Pin, PinOff, Plus, Trash2, TriangleAlert } from "lucide-react";
import type { NoteDTO, SubjectDTO } from "@/lib/types";
import { fmt } from "@/lib/format";
import { normalize } from "@/lib/subjects";
import { Panel } from "./Panel";
import { useDialogs } from "./Dialogs";
import { tr } from "@/lib/i18n";

type SaveState = "saved" | "saving" | "error";
const SAVE_DELAY = 700;

/** Apuntes: lista de notas a la izquierda y editor grande a la derecha (se guarda solo). */
export function NotesView({
  notes, setNotes, subjects, query, vaultEnabled,
}: {
  notes: NoteDTO[];
  setNotes: React.Dispatch<React.SetStateAction<NoteDTO[]>>;
  subjects: SubjectDTO[];
  query: string;
  vaultEnabled: boolean;
}) {
  const { confirm, toast } = useDialogs();
  const [filter, setFilter] = useState<string>("all"); // "all" | "none" | subjectId
  const [selectedId, setSelectedId] = useState<string | null>(notes[0]?.id ?? null);
  const [save, setSave] = useState<SaveState>("saved");
  // Último resultado de la copia en Obsidian de cada nota
  const [vault, setVault] = useState<Record<string, { status: string; path?: string | null; message?: string }>>({});
  const pending = useRef(new Map<string, { patch: Partial<NoteDTO>; timer: ReturnType<typeof setTimeout> }>());
  const titleRef = useRef<HTMLInputElement>(null);
  const subjectById = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects]);

  const visible = useMemo(() => {
    const q = normalize(query.trim());
    return notes
      .filter((n) => filter === "all" || (filter === "none" ? !n.subjectId : n.subjectId === filter))
      .filter((n) => !q || normalize(`${n.title} ${n.content} ${subjectById.get(n.subjectId ?? "")?.code ?? ""}`).includes(q))
      .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt.localeCompare(a.updatedAt));
  }, [notes, filter, query, subjectById]);

  const note = notes.find((n) => n.id === selectedId) ?? null;

  /* ------------------------- guardado ------------------------- */

  const send = useCallback(async (id: string) => {
    const entry = pending.current.get(id);
    if (!entry) return;
    clearTimeout(entry.timer);
    pending.current.delete(id);
    setSave("saving");
    const res = await fetch(`/api/notes/${id}`, { method: "PATCH", body: JSON.stringify(entry.patch) }).catch(() => null);
    setSave(res?.ok ? (pending.current.size ? "saving" : "saved") : "error");
    const json = res?.ok ? await res.json().catch(() => null) : null;
    if (json?.vault) {
      setVault((v) => ({ ...v, [id]: json.vault }));
      if (json.vault.path) setNotes((ns) => ns.map((n) => (n.id === id ? { ...n, vaultPath: json.vault.path } : n)));
    }
  }, [setNotes]);

  const flushAll = useCallback(() => {
    for (const id of [...pending.current.keys()]) void send(id);
  }, [send]);

  /** Cambia la nota en pantalla al momento y la guarda en el servidor un poco después. */
  function update(id: string, patch: Partial<NoteDTO>) {
    setNotes((ns) => ns.map((n) => (n.id === id ? { ...n, ...patch, updatedAt: new Date().toISOString() } : n)));
    const prev = pending.current.get(id);
    if (prev) clearTimeout(prev.timer);
    const merged = { ...prev?.patch, ...patch };
    pending.current.set(id, { patch: merged, timer: setTimeout(() => send(id), SAVE_DELAY) });
    setSave("saving");
  }

  // Ctrl+S guarda ya; al salir de Apuntes o cerrar la ventana, también.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        flushAll();
      }
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("beforeunload", flushAll);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("beforeunload", flushAll);
      flushAll();
    };
  }, [flushAll]);

  /* ------------------------- acciones ------------------------- */

  async function createNote() {
    flushAll();
    const subjectId = filter !== "all" && filter !== "none" ? filter : null;
    const res = await fetch("/api/notes", { method: "POST", body: JSON.stringify({ subjectId }) }).catch(() => null);
    if (!res?.ok) return setSave("error");
    const { note: n } = await res.json();
    const dto: NoteDTO = {
      id: n.id, title: n.title, content: n.content, pinned: n.pinned, subjectId: n.subjectId, vaultPath: null,
      createdAt: n.createdAt, updatedAt: n.updatedAt,
    };
    setNotes((ns) => [dto, ...ns]);
    setSelectedId(dto.id);
    setTimeout(() => titleRef.current?.focus(), 50);
  }

  async function deleteNote(n: NoteDTO) {
    const inVault = vaultEnabled && Boolean(n.vaultPath);
    const ok = await confirm({
      title: tr("¿Borrar la nota \"{v0}\"?", { v0: n.title || tr("Sin título") }),
      message: inVault
        ? tr("Se eliminará del panel. Su copia en Obsidian irá a la papelera de la bóveda (.trash), por si la necesitas.")
        : tr("Se eliminará del panel y no se puede deshacer."),
      confirmLabel: tr("Borrar"),
      danger: true,
    });
    if (!ok) return;
    const entry = pending.current.get(n.id);
    if (entry) clearTimeout(entry.timer);
    pending.current.delete(n.id);
    const rest = notes.filter((x) => x.id !== n.id);
    setNotes(rest);
    setSelectedId(visible.find((x) => x.id !== n.id)?.id ?? null);
    const res = await fetch(`/api/notes/${n.id}`, { method: "DELETE" }).catch(() => null);
    if (res?.ok) toast(inVault ? tr("Nota borrada · la copia de Obsidian está en .trash") : tr("Nota borrada"), "success");
    else toast(tr("No se pudo borrar la nota"), "error");
  }

  function select(id: string) {
    flushAll();
    setSelectedId(id);
  }

  /* ------------------------- vista ------------------------- */

  const words = note?.content.trim() ? note.content.trim().split(/\s+/).length : 0;
  const filterSubjects = subjects.filter((s) => notes.some((n) => n.subjectId === s.id) || filter === s.id);

  return (
    <div className="flex min-h-0 flex-1 gap-3">
      {/* Lista de notas */}
      <Panel
        icon={NotebookPen}
        title={tr("Apuntes")}
        className="w-[340px] shrink-0"
        bodyClassName="flex flex-col"
        right={<span className="text-[11px] text-slate-500">{tr(notes.length === 1 ? "{n} nota" : "{n} notas", { n: notes.length })}</span>}
      >
        <div className="shrink-0 space-y-3 border-b border-white/5 p-3">
          <button
            onClick={createNote}
            className="flex h-9 w-full items-center justify-center gap-1.5 rounded-lg border border-accent/40 bg-accent/10 text-xs font-medium text-accent transition hover:bg-accent/20"
          >
            <Plus className="h-3.5 w-3.5" /> {filter !== "all" && filter !== "none" && subjectById.get(filter) ? tr("Nueva nota de {code}", { code: subjectById.get(filter)!.code }) : tr("Nueva nota")}
          </button>
          <div className="flex flex-wrap gap-1.5">
            <FilterChip active={filter === "all"} onClick={() => setFilter("all")} label={tr("Todas")} />
            {(filterSubjects.length ? filterSubjects : subjects).map((s) => (
              <FilterChip key={s.id} active={filter === s.id} onClick={() => setFilter(s.id)} label={s.code} color={s.color} />
            ))}
            {notes.some((n) => !n.subjectId) && <FilterChip active={filter === "none"} onClick={() => setFilter("none")} label={tr("Sin asignatura")} />}
          </div>
        </div>
        <ul className="thin-scroll min-h-0 flex-1 overflow-y-auto">
          {visible.length === 0 && (
            <li className="px-4 py-10 text-center text-xs text-slate-500">
              {notes.length ? tr("Ninguna nota coincide") : tr("Aún no tienes apuntes. Crea el primero con «Nueva nota».")}
            </li>
          )}
          {visible.map((n) => {
            const s = n.subjectId ? subjectById.get(n.subjectId) : undefined;
            const snippet = n.content.replace(/\s+/g, " ").trim().slice(0, 90);
            return (
              <li key={n.id}>
                <button
                  onClick={() => select(n.id)}
                  className={clsx(
                    "relative block w-full border-b border-white/5 px-4 py-3 text-left transition-colors",
                    n.id === selectedId ? "bg-white/[0.07]" : "hover:bg-white/[0.03]",
                  )}
                >
                  {n.id === selectedId && <span className="absolute inset-y-2 left-0 w-0.5 rounded-full bg-accent" />}
                  <div className="flex items-center gap-2">
                    {n.pinned && <Pin className="h-3 w-3 shrink-0 text-accent" />}
                    <span className={clsx("truncate text-[13px]", n.title ? "text-slate-100" : "italic text-slate-500")}>{n.title || tr("Sin título")}</span>
                  </div>
                  {snippet && <p className="mt-1 line-clamp-2 text-[11.5px] leading-snug text-slate-400">{snippet}</p>}
                  <div className="mt-1.5 flex items-center gap-2 text-[10.5px] text-slate-500">
                    {s && (
                      <span className="flex items-center gap-1">
                        <span className="h-1.5 w-1.5 rounded-full" style={{ background: s.color }} />
                        {s.code}
                      </span>
                    )}
                    <span className="ml-auto">{fmt(n.updatedAt, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</span>
                  </div>
                </button>
              </li>
            );
          })}
        </ul>
      </Panel>

      {/* Editor */}
      <section className="glass flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
        {!note ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 text-sm text-slate-500">
            <NotebookPen className="h-8 w-8 text-slate-600" strokeWidth={1.25} />
            {notes.length ? tr("Elige una nota de la lista") : tr("Crea tu primera nota")}
            <button onClick={createNote} className="mt-1 flex h-9 items-center gap-1.5 rounded-lg border border-accent/40 bg-accent/10 px-4 text-xs font-medium text-accent hover:bg-accent/20">
              <Plus className="h-3.5 w-3.5" /> {tr("Nueva nota")}
            </button>
          </div>
        ) : (
          <>
            <header className="flex shrink-0 items-center gap-3 border-b border-white/5 px-6 py-3">
              <select
                value={note.subjectId ?? ""}
                onChange={(e) => update(note.id, { subjectId: e.target.value || null })}
                className="h-8 rounded-lg border border-white/10 bg-white/[0.04] px-2 text-xs text-slate-200 focus:border-accent/50 focus:outline-none [&>option]:bg-slate-900"
                style={note.subjectId && subjectById.get(note.subjectId) ? { color: subjectById.get(note.subjectId)!.color } : undefined}
              >
                <option value="">{tr("Sin asignatura")}</option>
                {subjects.map((s) => <option key={s.id} value={s.id}>{s.code}</option>)}
              </select>
              <button
                onClick={() => update(note.id, { pinned: !note.pinned })}
                title={note.pinned ? tr("Desfijar") : tr("Fijar arriba de la lista")}
                className={clsx("flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs transition", note.pinned ? "border-accent/40 bg-accent/10 text-accent" : "border-white/10 text-slate-400 hover:text-white")}
              >
                {note.pinned ? <PinOff className="h-3.5 w-3.5" /> : <Pin className="h-3.5 w-3.5" />}
                {note.pinned ? tr("Fijada") : tr("Fijar")}
              </button>
              <span className="ml-auto flex items-center gap-1.5 text-[11px] text-slate-500">
                {save === "saving" && <><Loader2 className="h-3.5 w-3.5 animate-spin" /> {tr("Guardando…")}</>}
                {save === "saved" && <><Check className="h-3.5 w-3.5 text-emerald-400" /> {tr("Guardado")}</>}
                {save === "error" && <span className="flex items-center gap-1.5 text-rose-300"><TriangleAlert className="h-3.5 w-3.5" /> {tr("No se ha podido guardar")}</span>}
              </span>
              <button onClick={() => deleteNote(note)} title={tr("Borrar nota")} className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 transition hover:bg-white/5 hover:text-rose-300">
                <Trash2 className="h-4 w-4" />
              </button>
            </header>
            <div className="flex min-h-0 flex-1 flex-col px-8 pb-4 pt-6">
              <input
                ref={titleRef}
                value={note.title}
                onChange={(e) => update(note.id, { title: e.target.value })}
                placeholder={tr("Título")}
                maxLength={200}
                className="w-full shrink-0 bg-transparent text-2xl font-light text-white placeholder:text-slate-600 focus:outline-none"
              />
              <textarea
                value={note.content}
                onChange={(e) => update(note.id, { content: e.target.value })}
                placeholder={tr("Escribe tus apuntes aquí…\n\nPor ejemplo: comandos, conceptos para el examen, dudas para el profe…")}
                spellCheck
                className="thin-scroll mt-4 min-h-0 w-full flex-1 resize-none bg-transparent text-[14.5px] leading-relaxed text-slate-200 placeholder:text-slate-600 focus:outline-none"
              />
              <div className="mt-2 flex shrink-0 justify-between gap-4 text-[10.5px] text-slate-600">
                <span className="flex min-w-0 items-center gap-3">
                  {tr(words === 1 ? "{n} palabra" : "{n} palabras", { n: words })}
                  {vaultEnabled && <VaultBadge note={note} info={vault[note.id]} />}
                </span>
                <span>Creada el {fmt(note.createdAt, { day: "numeric", month: "long", year: "numeric" })} · Ctrl+S guarda al momento</span>
              </div>
            </div>
          </>
        )}
      </section>
    </div>
  );
}

/** "En Obsidian: Apuntes/Título.md", o por qué todavía no está. */
function VaultBadge({ note, info }: { note: NoteDTO; info?: { status: string; path?: string | null; message?: string } }) {
  if (info?.status === "off") {
    return <span className="truncate text-amber-300/80">{tr("No se encuentra la bóveda de Obsidian (revisa OBSIDIAN_VAULT en .env.local)")}</span>;
  }
  if (info?.status === "error") {
    return <span className="truncate text-rose-300/80" title={info.message}>{tr("No se pudo copiar a Obsidian")}</span>;
  }
  if (!note.title.trim()) return <span className="truncate">{tr("Pon un título para guardarla en Obsidian")}</span>;
  const p = info?.path ?? note.vaultPath;
  if (!p) return <span className="truncate">{tr("Se copiará a Obsidian al guardar")}</span>;
  return (
    <span className="flex min-w-0 items-center gap-1 text-violet-300/80" title={p}>
      <Gem className="h-3 w-3 shrink-0" /> <span className="truncate">En Obsidian: {p.replace(/\\/g, "/")}</span>
    </span>
  );
}

function FilterChip({ active, onClick, label, color }: { active: boolean; onClick: () => void; label: string; color?: string }) {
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
