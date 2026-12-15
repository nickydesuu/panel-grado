"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import clsx from "clsx";
import { Check, Cloud } from "lucide-react";
import type { MoodleCourse, SettingsDTO, UserDTO } from "@/lib/types";
import { CalendarSection, CloudSection, MoodleSection, PreferencesSection, SubjectsSection } from "./settings/Sections";
import { Button, Card, Field, Status, api, fieldClass } from "./settings/ui";
import { LanguagePicker } from "./LanguagePicker";
import { t } from "@/lib/i18n";
import { tr } from "@/lib/i18n";

const STEPS = ["Tu cuenta", "Moodle", "Calendario", "Asignaturas", "Preferencias"];

/**
 * Asistente de la primera vez: crea tu cuenta y conecta tus cosas.
 * Todo (salvo la cuenta) se puede saltar y cambiar después en Ajustes.
 */
export function SetupWizard({ user, settings: initial, firstUser }: { user: UserDTO | null; settings: SettingsDTO | null; firstUser: boolean }) {
  const router = useRouter();
  const [step, setStep] = useState(user ? 1 : 0);
  const [settings, setSettings] = useState<SettingsDTO | null>(initial);
  const [courses, setCourses] = useState<MoodleCourse[] | undefined>();
  const [finishing, setFinishing] = useState(false);
  const [pending, setPending] = useState<MoodleCourse[]>([]);
  const [advancing, setAdvancing] = useState(false);
  const [showCloud, setShowCloud] = useState(false);

  // Tras crear la cuenta el servidor vuelve a cargar la página con los ajustes
  useEffect(() => { if (initial) setSettings(initial); }, [initial]);
  useEffect(() => { if (user && step === 0) setStep(1); }, [user, step]);

  /** "Siguiente": en Asignaturas se añaden los cursos marcados aunque no se haya pulsado "Añadir". */
  async function next() {
    if (step === 3 && pending.length) {
      setAdvancing(true);
      await api("/api/subjects", "POST", { courses: pending });
      setAdvancing(false);
    }
    setStep((s) => s + 1);
  }

  async function finish() {
    setFinishing(true);
    await api("/api/settings", "PATCH", { setupDone: true });
    // Primera sincronización ya con las asignaturas elegidas (no se espera: el panel se abre ya).
    void api("/api/sync", "POST");
    router.replace("/");
    router.refresh();
  }

  return (
    <main className="flex min-h-[calc(100vh-var(--tb))] items-start justify-center overflow-y-auto p-8">
      <div className="flex w-full max-w-5xl gap-6">
        {/* Pasos */}
        <aside className="glass sticky top-8 h-fit w-64 shrink-0 p-6">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/icon-192.png" alt="" className="h-12 w-12" />
          <h1 className="mt-3 text-xl font-light text-white">{tr("Panel Grado")}</h1>
          <p className="mb-6 text-[13px] text-slate-400">{firstUser ? t("Vamos a dejarlo listo") : t("Configura tu cuenta")}</p>
          <ol className="space-y-1">
            {STEPS.map((s, i) => (
              <li key={s} className={clsx("flex items-center gap-3 rounded-lg px-2 py-2 text-[13px]", i === step ? "bg-white/[0.06] text-white" : i < step ? "text-slate-300" : "text-slate-500")}>
                <span className={clsx(
                  "flex h-6 w-6 items-center justify-center rounded-full border text-[11px]",
                  i < step ? "border-emerald-400/40 bg-emerald-400/15 text-emerald-300" : i === step ? "border-accent/50 text-accent" : "border-white/10",
                )}>
                  {i < step ? <Check className="h-3.5 w-3.5" /> : i + 1}
                </span>
                {t(s)}
              </li>
            ))}
          </ol>
          <div className="mt-6 border-t border-white/5 pt-4"><LanguagePicker account={Boolean(user)} compact /></div>
        </aside>

        {/* Contenido */}
        <div className="min-w-0 flex-1 space-y-4">
          {step === 0 && <AccountCreate firstUser={firstUser} onDone={() => { router.refresh(); setStep(1); }} />}
          {step === 0 && firstUser && (
            showCloud ? <CloudSection newDevice /> : (
              <button onClick={() => setShowCloud(true)} className="flex items-center gap-2 px-1 text-[13px] text-slate-400 transition hover:text-accent">
                <Cloud className="h-4 w-4" /> {t("¿Ya usas Panel Grado en otro PC con la nube? Conecta este PC a tu nube")}
              </button>
            )
          )}
          {step === 1 && settings && <MoodleSection settings={settings} onSaved={setSettings} onCourses={setCourses} />}
          {step === 2 && settings && <CalendarSection settings={settings} onSaved={setSettings} />}
          {step === 3 && settings && <SubjectsSection courses={courses} onPending={setPending} />}
          {step === 4 && settings && <PreferencesSection settings={settings} onSaved={setSettings} />}
          {step > 0 && !settings && <Card title={t("Cargando…")}><Status ok={null} text={t("Preparando tu cuenta…")} /></Card>}

          {step > 0 && (
            <div className="flex items-center justify-between">
              <Button kind="ghost" onClick={() => setStep((s) => Math.max(1, s - 1))} disabled={step === 1}>{t("Atrás")}</Button>
              {step < STEPS.length - 1 ? (
                <div className="flex gap-2">
                  <Button kind="ghost" onClick={() => setStep((s) => s + 1)}>{t("Omitir")}</Button>
                  <Button kind="primary" busy={advancing} onClick={next}>{t("Siguiente")}</Button>
                </div>
              ) : (
                <Button kind="primary" busy={finishing} onClick={finish}>{t("Terminar y abrir el panel")}</Button>
              )}
            </div>
          )}
        </div>
      </div>
    </main>
  );
}

function AccountCreate({ firstUser, onDone }: { firstUser: boolean; onDone: () => void }) {
  const router = useRouter();
  const [displayName, setDisplayName] = useState("");
  const [course, setCourse] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [repeat, setRepeat] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function create() {
    if (password !== repeat) return setError(t("Las contraseñas no coinciden"));
    setBusy(true);
    setError("");
    const r = await api("/api/auth/register", "POST", { displayName, course, username: username.toLowerCase(), password });
    setBusy(false);
    if (r.error) return setError(r.error);
    onDone();
  }

  return (
    <Card
      title={firstUser ? t("Crea tu cuenta") : t("Crear otra cuenta")}
      description={t("Cada persona que use el panel en este PC tiene su cuenta, con sus propias tareas, apuntes y conexiones. La contraseña es solo para entrar al panel (no es la de Moodle).")}
    >
      <div className="grid grid-cols-2 gap-3">
        <Field label={t("Tu nombre")}><input autoFocus className={fieldClass} value={displayName} onChange={(e) => setDisplayName(e.target.value)} placeholder={t("Tu nombre")} /></Field>
        <Field label={t("Curso (opcional)")}><input className={fieldClass} value={course} onChange={(e) => setCourse(e.target.value)} placeholder={tr("CFGS ASIX · 1r")} /></Field>
      </div>
      <Field label={t("Usuario")} hint={t("Para entrar al panel: 3-32 letras o números, sin espacios.")}>
        <input className={fieldClass} value={username} onChange={(e) => setUsername(e.target.value.replace(/\s/g, ""))} autoComplete="username" spellCheck={false} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label={t("Contraseña")}><input className={fieldClass} type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" /></Field>
        <Field label={t("Repite la contraseña")}><input className={fieldClass} type="password" value={repeat} onChange={(e) => setRepeat(e.target.value)} onKeyDown={(e) => e.key === "Enter" && create()} autoComplete="new-password" /></Field>
      </div>
      <div className="flex items-center gap-3">
        <Button kind="primary" busy={busy} onClick={create} disabled={!displayName || !username || !password}>{t("Crear cuenta")}</Button>
        {!firstUser && <Button kind="ghost" onClick={() => router.push("/login")}>{t("Volver")}</Button>}
      </div>
      <Status ok={false} text={error} />
    </Card>
  );
}
