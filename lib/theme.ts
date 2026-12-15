/**
 * Tema visual configurable. Se guarda en localStorage y se aplica como
 * variables CSS en <html> (las clases de Tailwind `accent`, `accent2` y la
 * utilidad `glass` leen esas variables).
 */
export interface Theme {
  accent: string; // botones, pestañas, día de hoy, línea "Entregas"
  accent2: string; // línea "Hechas", detalles secundarios
  kpiPending: string;
  kpiDone: string;
  kpiNext: string;
  kpiGlobal: string;
  bg: string; // fondo base
  glow1: string; // destello arriba-izquierda
  glow2: string; // destello central
  glow3: string; // destello abajo-derecha
  glassTint: string; // color del cristal de las tarjetas
  glassOpacity: number; // 0-100 (%) opacidad de los paneles
  glassBlur: number; // px
  glowStrength: number; // 0-60 (%)
  bgImage: string | null; // URL de la imagen de fondo (/api/background?v=...) o null
  bgImageDim: number; // 0-90 (%) oscurecer la imagen para que se lea bien
  bgImageBlur: number; // 0-20 px desenfoque de la imagen
}

export const THEME_LABELS: Record<keyof Theme, string> = {
  accent: "Acento principal",
  accent2: "Acento secundario",
  kpiPending: "Pendientes",
  kpiDone: "Completadas",
  kpiNext: "Próxima entrega",
  kpiGlobal: "Progreso global",
  bg: "Fondo",
  glow1: "Destello 1",
  glow2: "Destello 2",
  glow3: "Destello 3",
  glassTint: "Tinte del cristal",
  glassOpacity: "Opacidad de los paneles",
  glassBlur: "Desenfoque",
  glowStrength: "Intensidad destellos",
  bgImage: "Imagen de fondo",
  bgImageDim: "Oscurecer imagen",
  bgImageBlur: "Desenfocar imagen",
};

export const DEFAULT_THEME: Theme = {
  accent: "#22d3ee",
  accent2: "#a78bfa",
  kpiPending: "#fbbf24",
  kpiDone: "#34d399",
  kpiNext: "#22d3ee",
  kpiGlobal: "#a78bfa",
  bg: "#04060d",
  glow1: "#7c3aed",
  glow2: "#4338ca",
  glow3: "#0891b2",
  glassTint: "#020617",
  glassOpacity: 45,
  glassBlur: 12,
  glowStrength: 30,
  bgImage: null,
  bgImageDim: 35,
  bgImageBlur: 0,
};

export const PRESETS: { name: string; theme: Theme }[] = [
  { name: "Noche cian", theme: DEFAULT_THEME },
  {
    name: "Aurora",
    theme: { ...DEFAULT_THEME, accent: "#34d399", accent2: "#f472b6", kpiNext: "#34d399", kpiGlobal: "#f472b6", kpiDone: "#2dd4bf", glow1: "#059669", glow2: "#0f766e", glow3: "#be185d", bg: "#03080a" },
  },
  {
    name: "Atardecer",
    theme: { ...DEFAULT_THEME, accent: "#fb923c", accent2: "#f43f5e", kpiPending: "#facc15", kpiNext: "#fb923c", kpiGlobal: "#f43f5e", glow1: "#c2410c", glow2: "#9f1239", glow3: "#7c3aed", bg: "#0a0507", glassTint: "#0c0a09" },
  },
  {
    name: "Océano",
    theme: { ...DEFAULT_THEME, accent: "#38bdf8", accent2: "#818cf8", kpiNext: "#38bdf8", kpiGlobal: "#818cf8", glow1: "#1d4ed8", glow2: "#0369a1", glow3: "#0e7490", bg: "#020617" },
  },
  {
    name: "Grafito",
    theme: { ...DEFAULT_THEME, accent: "#e2e8f0", accent2: "#94a3b8", kpiPending: "#e2e8f0", kpiDone: "#cbd5e1", kpiNext: "#f8fafc", kpiGlobal: "#94a3b8", glow1: "#334155", glow2: "#1e293b", glow3: "#475569", bg: "#050505", glassTint: "#0a0a0a", glowStrength: 20 },
  },
];

export const THEME_STORAGE_KEY = "panel-theme";

/** Clave del tema del usuario con sesión (cookie panel_uid): cada usuario tiene sus colores. */
export function themeKey(): string {
  if (typeof document === "undefined") return THEME_STORAGE_KEY;
  const uid = document.cookie.match(/(?:^|;\s*)panel_uid=([^;]+)/)?.[1];
  return uid ? `${THEME_STORAGE_KEY}:${uid}` : THEME_STORAGE_KEY;
}

export function themeToVars(t: Theme): Record<string, string> {
  return {
    "--accent": t.accent,
    "--accent-2": t.accent2,
    "--bg": t.bg,
    "--glow-1": t.glow1,
    "--glow-2": t.glow2,
    "--glow-3": t.glow3,
    "--glow-strength": String(t.glowStrength / 100),
    "--glass-tint": t.glassTint,
    "--glass-alpha": `${t.glassOpacity}%`,
    "--glass-blur": `${t.glassBlur}px`,
    "--bg-image": t.bgImage ? `url("${t.bgImage}")` : "none",
    "--bg-image-dim": String(t.bgImage ? t.bgImageDim / 100 : 0), // sin imagen no oscurece nada
    "--bg-image-blur": `${t.bgImageBlur}px`,
  };
}

/** Script que se ejecuta antes de pintar la página: aplica el tema guardado sin parpadeo. */
export const THEME_BOOT_SCRIPT = `try{var m=document.cookie.match(/(?:^|;\\s*)panel_uid=([^;]+)/);var t=JSON.parse(localStorage.getItem("${THEME_STORAGE_KEY}"+(m?":"+m[1]:""))||"null");if(t&&t.vars){for(var k in t.vars)document.documentElement.style.setProperty(k,t.vars[k])}}catch(e){}`;
