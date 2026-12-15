"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { SettingsDTO, UserDTO } from "@/lib/types";
import { AccountSection, CalendarSection, MoodleSection, PreferencesSection, SubjectsSection, UninstallSection, UpdatesSection } from "./settings/Sections";

/** Vista "Ajustes" del menú: lo mismo que el asistente, todo en una página. */
export function SettingsView({ user, settings: initial }: { user: UserDTO; settings: SettingsDTO }) {
  const router = useRouter();
  const [settings, setSettings] = useState(initial);
  const saved = (s: SettingsDTO) => {
    setSettings(s);
    router.refresh(); // el resto del panel (barra lateral, asignaturas…) se actualiza
  };

  return (
    <div className="thin-scroll min-h-0 flex-1 overflow-y-auto pr-1">
      <div className="mx-auto grid max-w-6xl grid-cols-1 gap-3 pb-6 xl:grid-cols-2">
        <div className="space-y-3">
          <MoodleSection settings={settings} onSaved={saved} />
          <CalendarSection settings={settings} onSaved={saved} />
          <PreferencesSection settings={settings} onSaved={saved} />
        </div>
        <div className="space-y-3">
          <SubjectsSection onChanged={() => router.refresh()} />
          <AccountSection user={user} />
          <UpdatesSection />
          <UninstallSection settings={settings} />
          <p className="px-1 text-[11px] text-slate-600">Panel Grado {settings.appVersion}</p>
        </div>
      </div>
    </div>
  );
}
