import clsx from "clsx";
import type { LucideIcon } from "lucide-react";

/** Tarjeta de cristal con cabecera (como los paneles de la referencia). */
export function Panel({
  icon: Icon,
  title,
  right,
  className,
  bodyClassName,
  highlight,
  children,
}: {
  icon: LucideIcon;
  title: string;
  right?: React.ReactNode;
  className?: string;
  bodyClassName?: string;
  highlight?: boolean;
  children: React.ReactNode;
}) {
  return (
    <section
      className={clsx(
        "glass flex min-h-0 flex-col overflow-hidden transition-shadow duration-500",
        highlight && "ring-1 ring-accent/50 shadow-accent/20",
        className,
      )}
    >
      <header className="flex h-11 shrink-0 items-center gap-2.5 border-b border-white/5 bg-white/[0.02] px-4">
        <Icon className="h-4 w-4 text-slate-400" strokeWidth={1.5} />
        <h2 className="text-[13px] font-medium tracking-wide text-slate-200">{title}</h2>
        <div className="ml-auto flex items-center gap-2">{right}</div>
      </header>
      <div className={clsx("min-h-0 flex-1", bodyClassName)}>{children}</div>
    </section>
  );
}
