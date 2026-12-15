import { ConnectionIcon } from "./ConnectionIcon";

/**
 * Barra de título de la app de escritorio (Electron): icono + nombre, y se arrastra para mover la
 * ventana (doble clic = maximizar). Los botones de minimizar / maximizar / cerrar los pone Windows
 * encima, a la derecha (titleBarOverlay en electron/main.cjs). En el navegador no se muestra.
 */
export function TitleBar() {
  return (
    <div className="titlebar fixed inset-x-0 top-0 z-[80] h-[var(--tb)] select-none items-center gap-2 border-b border-white/[0.06] bg-black/20 pl-3 pr-[var(--tb-pr,150px)] backdrop-blur-md">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/icon-192.png" alt="" className="h-[18px] w-[18px]" draggable={false} />
      <span className="text-[12.5px] font-light tracking-wide text-slate-300">Panel Grado</span>
      <ConnectionIcon withLabel className="ml-auto" />
    </div>
  );
}
