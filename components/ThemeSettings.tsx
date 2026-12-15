"use client";

import { useEffect, useRef, useState } from "react";
import clsx from "clsx";
import { Eye, EyeOff, Image as ImageIcon, RotateCcw, Trash2, X } from "lucide-react";
import { DEFAULT_THEME, PRESETS, THEME_LABELS, type Theme } from "@/lib/theme";
import type { SubjectDTO } from "@/lib/types";
import { useTheme } from "./ThemeProvider";
import { tr } from "@/lib/i18n";

type ColorKey = { [K in keyof Theme]: Theme[K] extends string ? K : never }[keyof Theme];

const GROUPS: { title: string; keys: ColorKey[] }[] = [
  { title: "Acentos", keys: ["accent", "accent2"] },
  { title: "Contadores", keys: ["kpiPending", "kpiDone", "kpiNext", "kpiGlobal"] },
  { title: "Fondo", keys: ["bg", "glow1", "glow2", "glow3", "glassTint"] },
];

/** Al cambiar de tema o restablecer, la imagen de fondo y sus ajustes se mantienen. */
const keepImage = (t: Theme) => ({
  bgImage: t.bgImage, bgImageDim: t.bgImageDim, bgImageBlur: t.bgImageBlur,
  ...(t.bgImage ? { glassOpacity: t.glassOpacity, glowStrength: t.glowStrength } : {}),
});

/** Elegir / quitar la imagen de fondo. La foto se sube al servidor del panel (carpeta data/). */
function BackgroundPicker({ image, onChange }: { image: string | null; onChange: (url: string | null) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function upload(file: File) {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/background", { method: "POST", headers: { "Content-Type": file.type }, body: file });
      const json = await res.json();
      if (!res.ok) setError(json.error ? tr(json.error) : tr("No se pudo subir la imagen"));
      else onChange(json.url);
    } catch {
      setError(tr("No se pudo subir la imagen"));
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    await fetch("/api/background", { method: "DELETE" }).catch(() => null);
    onChange(null);
  }

  return (
    <div className="space-y-2 pb-1">
      <div
        className="flex h-28 items-center justify-center overflow-hidden rounded-lg border border-white/10 bg-white/[0.03] bg-cover bg-center text-[11px] text-slate-500"
        style={image ? { backgroundImage: `url("${image}")` } : undefined}
      >
        {!image && tr("Sin imagen: se usa el degradado con destellos")}
      </div>
      <div className="flex gap-2">
        <button
          onClick={() => input.current?.click()}
          disabled={busy}
          className="flex h-8 flex-1 items-center justify-center gap-1.5 rounded-lg border border-accent/40 bg-accent/10 text-xs font-medium text-accent hover:bg-accent/20 disabled:opacity-50"
        >
          <ImageIcon className="h-3.5 w-3.5" /> {busy ? tr("Subiendo…") : image ? tr("Cambiar imagen…") : tr("Elegir imagen…")}
        </button>
        {image && (
          <button onClick={remove} title={tr("Quitar imagen de fondo")} className="flex h-8 items-center gap-1.5 rounded-lg border border-white/10 px-3 text-xs text-slate-300 hover:text-rose-300">
            <Trash2 className="h-3.5 w-3.5" /> {tr("Quitar")}
          </button>
        )}
      </div>
      <input
        ref={input}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/gif,image/avif"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) upload(f);
          e.target.value = "";
        }}
      />
      {error && <p className="text-[11px] text-rose-300">{error}</p>}
    </div>
  );
}

/** Panel lateral de configuración de colores (todo lo visual). */
export function ThemeSettings({
  subjects, onClose, onSubject,
}: {
  subjects: SubjectDTO[];
  onClose: () => void;
  onSubject: (id: string, patch: { color?: string; active?: boolean }) => void;
}) {
  const { theme, setTheme } = useTheme();
  const set = <K extends keyof Theme>(k: K, v: Theme[K]) => setTheme({ ...theme, [k]: v });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/30" onMouseDown={onClose}>
      <aside onMouseDown={(e) => e.stopPropagation()} className="glass m-3 flex w-[360px] flex-col overflow-hidden" style={{ background: "color-mix(in srgb, var(--glass-tint) 92%, transparent)", backdropFilter: "blur(24px)" }}>
        <header className="flex items-center border-b border-white/5 px-5 py-3.5">
          <h3 className="text-sm font-medium text-white">{tr("Personalización")}</h3>
          <button onClick={() => setTheme({ ...DEFAULT_THEME, ...keepImage(theme) })} title={tr("Restablecer colores (la imagen de fondo se mantiene)")} className="ml-auto flex items-center gap-1.5 rounded px-2 py-1 text-[11px] text-slate-400 hover:bg-white/5 hover:text-slate-200">
            <RotateCcw className="h-3.5 w-3.5" /> {tr("Restablecer")}
          </button>
          <button onClick={onClose} className="ml-1 rounded p-1 text-slate-500 hover:bg-white/5 hover:text-slate-200">
            <X className="h-4 w-4" />
          </button>
        </header>

        <div className="thin-scroll flex-1 space-y-6 overflow-y-auto px-5 py-4">
          <UiScaleSection />
          <Section title={tr("Temas")}>
            <div className="grid grid-cols-2 gap-2">
              {PRESETS.map((p) => (
                <button
                  key={p.name}
                  onClick={() => setTheme({ ...p.theme, ...keepImage(theme) })}
                  className={clsx(
                    "flex items-center gap-2 rounded-lg border px-2.5 py-2 text-left text-xs transition",
                    theme.accent === p.theme.accent && theme.glow1 === p.theme.glow1 ? "border-accent/50 bg-white/[0.06] text-white" : "border-white/10 text-slate-300 hover:bg-white/[0.04]",
                  )}
                >
                  <span className="flex -space-x-1">
                    {[p.theme.accent, p.theme.accent2, p.theme.glow1].map((c, i) => (
                      <span key={i} className="h-3.5 w-3.5 rounded-full border border-black/40" style={{ background: c }} />
                    ))}
                  </span>
                  {tr(p.name)}
                </button>
              ))}
            </div>
          </Section>

          <Section title={tr("Imagen de fondo")}>
            <BackgroundPicker
              image={theme.bgImage}
              onChange={(url) => setTheme({ ...theme, bgImage: url, ...(url && !theme.bgImage ? { glowStrength: 0 } : {}) })}
            />
            <Slider label={tr(THEME_LABELS.glassOpacity)} value={theme.glassOpacity} min={0} max={100} unit="%" onChange={(v) => set("glassOpacity", v)} />
            {theme.bgImage && (
              <>
                <Slider label={tr(THEME_LABELS.bgImageDim)} value={theme.bgImageDim} min={0} max={90} unit="%" onChange={(v) => set("bgImageDim", v)} />
                <Slider label={tr(THEME_LABELS.bgImageBlur)} value={theme.bgImageBlur} min={0} max={20} unit="px" onChange={(v) => set("bgImageBlur", v)} />
              </>
            )}
          </Section>

          {GROUPS.map((g) => (
            <Section key={g.title} title={tr(g.title)}>
              {g.keys.map((k) => (
                <ColorRow key={k} label={tr(THEME_LABELS[k])} value={theme[k]} onChange={(v) => set(k, v)} />
              ))}
            </Section>
          ))}

          <Section title={tr("Cristal")}>
            <Slider label={tr(THEME_LABELS.glassBlur)} value={theme.glassBlur} min={0} max={32} unit="px" onChange={(v) => set("glassBlur", v)} />
            <Slider label={tr(THEME_LABELS.glowStrength)} value={theme.glowStrength} min={0} max={60} unit="%" onChange={(v) => set("glowStrength", v)} />
          </Section>

          <Section title={tr("Asignaturas")}>
            <p className="-mt-1 mb-1 text-[11px] text-slate-500">{tr("Color de cada módulo. El ojo la muestra u oculta (y la sincronización ignora las ocultas).")}</p>
            {subjects.map((s) => (
              <div key={s.id} className={clsx("flex items-center gap-3 py-1", !s.active && "opacity-50")}>
                <input type="color" value={s.color} onChange={(e) => onSubject(s.id, { color: e.target.value })} className="h-6 w-8 shrink-0" />
                <span className="flex-1 truncate text-xs text-slate-300" title={s.name}>{s.code}</span>
                <button
                  onClick={() => onSubject(s.id, { active: !s.active })}
                  title={s.active ? tr("Ocultar asignatura") : tr("Mostrar asignatura")}
                  className="rounded p-1 text-slate-500 hover:bg-white/5 hover:text-slate-200"
                >
                  {s.active ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                </button>
              </div>
            ))}
          </Section>
        </div>
      </aside>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h4 className="mb-2.5 text-[10px] font-medium uppercase tracking-[0.14em] text-slate-500">{title}</h4>
      <div className="space-y-1.5">{children}</div>
    </section>
  );
}

function ColorRow({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <label className="flex items-center gap-3 py-0.5">
      <input type="color" value={value} onChange={(e) => onChange(e.target.value)} className="h-6 w-8 shrink-0" />
      <span className="flex-1 text-xs text-slate-300">{label}</span>
      <span className="font-mono text-[10.5px] uppercase text-slate-500">{value}</span>
    </label>
  );
}

function Slider({ label, value, min, max, unit, onChange }: { label: string; value: number; min: number; max: number; unit: string; onChange: (v: number) => void }) {
  return (
    <label className="block py-0.5">
      <div className="mb-1 flex text-xs text-slate-300">
        {label}
        <span className="ml-auto tabular-nums text-slate-500">{value}{unit}</span>
      </div>
      <input type="range" min={min} max={max} value={value} onChange={(e) => onChange(Number(e.target.value))} className="w-full accent-[var(--accent)]" />
    </label>
  );
}

/** Tamaño de la interfaz (zoom de la ventana): automático según la pantalla o a mano. Solo en la app. */
function UiScaleSection() {
  const [info, setInfo] = useState<{ available: boolean; mode?: "auto" | "manual"; current?: number } | null>(null);
  const [value, setValue] = useState(100);
  useEffect(() => {
    void fetch("/api/ui-scale").then((r) => r.json()).then((j) => { setInfo(j); if (j.current) setValue(Math.round(j.current * 100)); }).catch(() => undefined);
  }, []);
  async function set(scale: number | "auto") {
    const r = await fetch("/api/ui-scale", { method: "POST", body: JSON.stringify({ scale }) }).then((x) => x.json()).catch(() => null);
    if (r?.available) { setInfo(r); setValue(Math.round(r.current * 100)); }
  }
  if (!info?.available) return null;
  const auto = info.mode === "auto";
  return (
    <Section title={tr("Tamaño de la interfaz")}>
      <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-300">
        <input type="checkbox" checked={auto} onChange={(e) => set(e.target.checked ? "auto" : value / 100)} className="h-4 w-4 accent-[var(--accent)]" />
        {tr("Automático (se ajusta a la pantalla)")}
      </label>
      <div className={clsx("flex items-center gap-3", auto && "opacity-50")}>
        <input type="range" min={60} max={140} step={5} value={value} disabled={auto}
          onChange={(e) => setValue(Number(e.target.value))}
          onPointerUp={() => !auto && set(value / 100)} onKeyUp={() => !auto && set(value / 100)}
          className="flex-1 accent-[var(--accent)]" />
        <span className="w-10 text-right text-xs tabular-nums text-slate-300">{value}%</span>
      </div>
      <p className="text-[11px] text-slate-500">{tr("Si algo se ve cortado o muy grande, quita «Automático» y ajústalo aquí.")}</p>
    </Section>
  );
}
