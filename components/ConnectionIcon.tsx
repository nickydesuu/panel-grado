"use client";

import { useEffect, useState } from "react";
import clsx from "clsx";
import { Wifi, WifiOff } from "lucide-react";
import { tr } from "@/lib/i18n";

/**
 * ¿Hay internet? navigator.onLine solo dice si hay red (puede haber wifi sin internet), así que
 * además se prueba cada 30 s una dirección mínima de Google que responde vacío (sin enviar datos).
 */
function useOnline(): boolean | null {
  const [online, setOnline] = useState<boolean | null>(null);
  useEffect(() => {
    let alive = true;
    const check = async () => {
      if (!navigator.onLine) return alive && setOnline(false);
      try {
        await fetch("https://www.gstatic.com/generate_204", { mode: "no-cors", cache: "no-store", signal: AbortSignal.timeout(6000) });
        if (alive) setOnline(true);
      } catch {
        if (alive) setOnline(false);
      }
    };
    void check();
    const timer = setInterval(check, 30_000);
    const on = () => void check();
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      alive = false;
      clearInterval(timer);
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);
  return online;
}

/** Iconito de wifi: verde con internet, rojo sin internet. */
export function ConnectionIcon({ withLabel, className }: { withLabel?: boolean; className?: string }) {
  const online = useOnline();
  if (online === null) return null;
  const Icon = online ? Wifi : WifiOff;
  const text = online ? tr("Con internet") : tr("Sin internet");
  return (
    <span title={text} className={clsx("inline-flex items-center gap-1", online ? "text-emerald-300/90" : "text-rose-300", className)}>
      <Icon className="h-3.5 w-3.5" strokeWidth={2} />
      {withLabel && <span className="text-[10.5px]">{text}</span>}
    </span>
  );
}
