import clsx from "clsx";

/** Foto de perfil redonda, o la inicial del nombre si no hay foto. */
export function Avatar({ name, src, className }: { name: string; src?: string | null; className?: string }) {
  return (
    <span className={clsx("flex items-center justify-center overflow-hidden rounded-full border border-white/20 bg-gradient-to-br from-slate-800 to-slate-950 font-extralight text-white", className)}>
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" className="h-full w-full object-cover" draggable={false} />
      ) : (
        name.charAt(0).toUpperCase()
      )}
    </span>
  );
}
