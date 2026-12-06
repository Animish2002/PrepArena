interface ProgressBarProps {
  value: number
  total: number
  /** Tailwind height class */
  size?: 'h-1' | 'h-1.5' | 'h-2'
  className?: string
}

export default function ProgressBar({ value, total, size = 'h-1.5', className = '' }: ProgressBarProps) {
  const pct = total > 0 ? Math.min(100, Math.round((value / total) * 100)) : 0
  return (
    <div
      role="progressbar"
      aria-valuenow={pct}
      aria-valuemin={0}
      aria-valuemax={100}
      className={`${size} rounded-full bg-(--color-border) overflow-hidden ${className}`}
    >
      <div className="h-full rounded-full bg-(--color-accent) transition-all" style={{ width: `${pct}%` }} />
    </div>
  )
}
