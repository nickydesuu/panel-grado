"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { DEFAULT_THEME, themeKey, themeToVars, type Theme } from "@/lib/theme";

const ThemeCtx = createContext<{ theme: Theme; setTheme: (t: Theme) => void }>({
  theme: DEFAULT_THEME,
  setTheme: () => undefined,
});

export function useTheme() {
  return useContext(ThemeCtx);
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<Theme>(DEFAULT_THEME);

  // Cargar el tema guardado (el boot script ya aplicó las variables CSS antes de pintar).
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(themeKey()) ?? "null");
      if (saved?.theme) setThemeState({ ...DEFAULT_THEME, ...saved.theme });
    } catch {
      /* tema corrupto: se queda el de por defecto */
    }
  }, []);

  const setTheme = useCallback((t: Theme) => {
    setThemeState(t);
    const vars = themeToVars(t);
    for (const [k, v] of Object.entries(vars)) document.documentElement.style.setProperty(k, v);
    localStorage.setItem(themeKey(), JSON.stringify({ theme: t, vars }));
  }, []);

  return <ThemeCtx.Provider value={{ theme, setTheme }}>{children}</ThemeCtx.Provider>;
}
