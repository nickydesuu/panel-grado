/** Contador circular fino (estilo "16k Total balance" de la referencia). */
export function KpiRing({
  value,
  unit,
  progress,
  color,
  label,
  sub,
}: {
  value: string;
  unit?: string;
  progress: number; // 0..1
  color: string;
  label: string;
  sub?: React.ReactNode;
}) {
  const size = 84;
  const stroke = 3;
  const r = (size - stroke * 2) / 2;
  const c = 2 * Math.PI * r;
  const p = Math.max(0, Math.min(1, progress));

  return (
    <div className="glass flex items-center gap-4 px-5 py-3">
      <div className="relative shrink-0" style={{ width: size, height: size }}>
        <svg width={size} height={size} className="-rotate-90">
          <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgb(255 255 255 / 0.07)" strokeWidth={stroke} />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke={color}
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={c}
            strokeDashoffset={c * (1 - p)}
            style={{ filter: `drop-shadow(0 0 6px color-mix(in srgb, ${color} 55%, transparent))`, transition: "stroke-dashoffset 800ms ease, stroke 300ms" }}
          />
        </svg>
        <div className="absolute inset-0 flex items-baseline justify-center pt-[26px]">
          <span className="text-[28px] font-extralight leading-none text-white">{value}</span>
          {unit && <span className="ml-0.5 text-xs font-light text-slate-400">{unit}</span>}
        </div>
      </div>
      <div className="min-w-0">
        <p className="text-[15px] font-light text-slate-100">{label}</p>
        {sub && <div className="mt-1 truncate text-xs text-slate-400">{sub}</div>}
      </div>
    </div>
  );
}
