interface ProgressBarProps {
  value: number
  total: number
  /** Tailwind height class */
  size?: 'h-1' | 'h-1.5' | 'h-2'
  className?: string
}

/** Gradient bar with a light sweep while in progress and a green glow when complete. */
export default function ProgressBar({ value, total, size = 'h-1.5', className = '' }: ProgressBarProps) {
  const pct = total > 0 ? Math.min(100, Math.round((value / total) * 100)) : 0
  const done = pct === 100
  return (
    <div
      role="progressbar"
      aria-valuenow={pct}
      aria-valuemin={0}
      aria-valuemax={100}
      className={`${size} rounded-full bg-(--color-border) overflow-hidden ${className}`}
    >
      <div
        className={`h-full rounded-full transition-[width] duration-700 ease-out ${
          done
            ? 'bg-linear-to-r from-emerald-400 to-teal-300 shadow-[0_0_10px_rgba(52,211,153,0.7)]'
            : 'bg-linear-to-r from-(--color-accent) to-cyan-400'
        } ${pct > 0 && !done ? 'pa-shimmer' : ''}`}
        style={{ width: `${pct}%` }}
      />
    </div>
  )
}
