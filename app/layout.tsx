import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import { ThemeProvider } from "@/components/ThemeProvider";
import { DialogProvider } from "@/components/Dialogs";
import { THEME_BOOT_SCRIPT } from "@/lib/theme";
import { TitleBar } from "@/components/TitleBar";
import { I18nProvider } from "@/components/I18n";
import { cookies } from "next/headers";
import { LANG_COOKIE, isLang } from "@/lib/i18n";

/** Dentro de Electron se marca <html> antes de pintar, para dejar sitio a la barra de título. */
const FRAME_BOOT_SCRIPT = `if(/Electron\\//.test(navigator.userAgent))document.documentElement.classList.add("app-frame")`;
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter", weight: ["200", "300", "400", "500", "600"] });

export const metadata: Metadata = {
  title: "Panel Grado",
  description: "Admin panel personal para gestionar entregas, asignaturas y calendario",
  applicationName: "Panel Grado",
};

export const viewport: Viewport = { themeColor: "#04060d" };

const glow = (n: 1 | 2 | 3, mult = 1) => ({
  background: `var(--glow-${n})`,
  opacity: `calc(var(--glow-strength) * ${mult})`,
});

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const c = (await cookies()).get(LANG_COOKIE)?.value;
  const lang = isLang(c) ? c : "es";
  return (
    <html lang={lang} className={inter.variable} suppressHydrationWarning>
      <head>
        {/* Aplica el tema guardado antes de pintar (sin parpadeo de colores) */}
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT_SCRIPT }} />
        <script dangerouslySetInnerHTML={{ __html: FRAME_BOOT_SCRIPT }} />
      </head>
      <body className="font-sans antialiased">
        {/* Fondo fijo: noche profunda con destellos difuminados (colores configurables) */}
        <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
          <div className="absolute inset-0" style={{ background: "radial-gradient(ellipse at top left, color-mix(in srgb, var(--bg) 70%, #1e293b) 0%, var(--bg) 55%, color-mix(in srgb, var(--bg) 60%, black) 100%)" }} />
          {/* Imagen de fondo (opcional): se elige en Colores → Fondo */}
          <div className="absolute -inset-10 bg-cover bg-center" style={{ backgroundImage: "var(--bg-image)", filter: "blur(var(--bg-image-blur))" }} />
          <div className="absolute inset-0" style={{ background: "rgb(0 0 0 / var(--bg-image-dim))" }} />
          <div className="absolute -left-40 -top-40 h-[620px] w-[620px] rounded-full blur-[140px]" style={glow(1)} />
          <div className="absolute left-[38%] top-[30%] h-[460px] w-[460px] rounded-full blur-[150px]" style={glow(2, 0.8)} />
          <div className="absolute -bottom-48 -right-32 h-[680px] w-[680px] rounded-full blur-[160px]" style={glow(3, 0.85)} />
          <div className="absolute bottom-0 left-[15%] h-[300px] w-[500px] rounded-full blur-[130px]" style={glow(1, 0.6)} />
        </div>
        <I18nProvider lang={lang}>
          <TitleBar />
          <ThemeProvider>
            <DialogProvider>{children}</DialogProvider>
          </ThemeProvider>
        </I18nProvider>
      </body>
    </html>
  );
}
