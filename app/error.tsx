"use client"; // Los límites de error tienen que ser componentes de cliente

import { RefreshCw, WifiOff } from "lucide-react";
import { tr } from "@/lib/i18n";

/**
 * Si algo falla al cargar una página (lo más normal: usas la base de datos en la nube y no hay
 * internet), se muestra esto en vez de la pantalla de error de Next.
 */
export default function Error({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  return (
    <main className="flex min-h-[calc(100vh-var(--tb))] items-center justify-center p-6">
      <div className="glass w-[440px] p-8 text-center">
        <WifiOff className="mx-auto h-8 w-8 text-amber-300" strokeWidth={1.5} />
        <h1 className="mt-3 text-lg font-light text-white">{tr("No se han podido cargar tus datos")}</h1>
        <p className="mt-2 text-[13px] leading-relaxed text-slate-400">
          {tr("Si usas la sincronización entre dispositivos, comprueba que tienes internet. Si no, vuelve a intentarlo en unos segundos.")}
        </p>
        {error.digest && <p className="mt-2 text-[11px] text-slate-600">{error.digest}</p>}
        <button
          onClick={() => retry()}
          className="mx-auto mt-5 flex h-10 items-center gap-2 rounded-lg border border-accent/40 bg-accent/15 px-4 text-sm font-medium text-accent transition hover:bg-accent/25"
        >
          <RefreshCw className="h-4 w-4" /> {tr("Reintentar")}
        </button>
      </div>
    </main>
  );
}
