import { IconRefresh, IconAlertTriangle, IconDatabase } from '@tabler/icons-react'
import { formatBytes, type StorageUsage } from '../../lib/library'

interface StorageMeterProps {
  usage: StorageUsage | null
  loading?: boolean
  onRefresh?: () => void
  compact?: boolean
}

function usageTone(usage: StorageUsage) {
  const frac = (usage.usedBytes + usage.reservedBytes) / usage.safeLimitBytes
  if (frac >= 0.9) return { bar: 'bg-red-500', text: 'text-red-500' }
  if (frac >= 0.7) return { bar: 'bg-amber-500', text: 'text-amber-500' }
  return { bar: 'bg-emerald-500', text: 'text-emerald-500' }
}

export default function StorageMeter({ usage, loading, onRefresh, compact }: StorageMeterProps) {
  if (!usage) {
    return <div className={`${compact ? 'h-8' : 'h-28'} rounded-xl bg-(--color-bg) border border-(--color-border) animate-pulse`} />
  }

  const tone = usageTone(usage)
  const pct = (b: number) => `${Math.min(100, (b / usage.limitBytes) * 100)}%`
  const safePct = (usage.safeLimitBytes / usage.limitBytes) * 100

  if (compact) {
    return (
      <div className="flex items-center gap-2 text-xs text-(--color-text-secondary)">
        <IconDatabase size={14} className={tone.text} />
        <div className="w-20 h-1.5 rounded-full bg-(--color-cell-empty) overflow-hidden">
          <div className={`h-full ${tone.bar}`} style={{ width: pct(usage.usedBytes) }} />
        </div>
        <span className="tabular-nums whitespace-nowrap">
          {formatBytes(usage.usedBytes)} / {formatBytes(usage.limitBytes, 0)}
        </span>
      </div>
    )
  }

  return (
    <div className="p-4 rounded-2xl border border-(--color-border) bg-(--color-bg) space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-(--color-text-secondary)">
            R2 storage · free tier
          </p>
          <p className="mt-1 text-lg font-bold text-(--color-text-primary) tabular-nums">
            {formatBytes(usage.usedBytes, 2)}
            <span className="text-sm font-medium text-(--color-text-secondary)"> of {formatBytes(usage.limitBytes, 0)}</span>
          </p>
          <p className={`text-xs font-medium ${tone.text}`}>
            {formatBytes(usage.availableBytes, 2)} available for uploads
          </p>
        </div>
        {onRefresh && (
          <button
            onClick={onRefresh}
            disabled={loading}
            title="Recount now"
            className="p-2 rounded-lg text-(--color-text-secondary) hover:text-(--color-text-primary) hover:bg-(--color-surface) disabled:opacity-50"
          >
            <IconRefresh size={16} className={loading ? 'animate-spin' : ''} />
          </button>
        )}
      </div>

      <div className="relative h-2.5 rounded-full bg-(--color-cell-empty) overflow-hidden">
        <div className={`absolute inset-y-0 left-0 ${tone.bar}`} style={{ width: pct(usage.usedBytes) }} />
        {usage.reservedBytes > 0 && (
          <div
            className={`absolute inset-y-0 ${tone.bar} opacity-40`}
            style={{ left: pct(usage.usedBytes), width: pct(usage.reservedBytes) }}
          />
        )}
        {/* uploads stop at limit - reserve */}
        <div className="absolute inset-y-0 w-0.5 bg-red-500/70" style={{ left: `${safePct}%` }} />
      </div>
      <p className="text-[11px] text-(--color-text-secondary)">
        Uploads are blocked past {formatBytes(usage.safeLimitBytes, 1)} (the red mark), keeping a{' '}
        {formatBytes(usage.reserveBytes, 0)} safety margin below the 10 GB free tier.
        {usage.reservedBytes > 0 && ` ${formatBytes(usage.reservedBytes)} is held for uploads in progress.`}
      </p>

      <div className="space-y-1">
        {usage.buckets.map((b) => (
          <div key={b.name} className="flex items-center justify-between gap-2 text-xs">
            <span className="truncate text-(--color-text-primary)">
              {b.label}
              {b.source === 'analytics' && <span className="text-(--color-text-secondary)"> · other project</span>}
            </span>
            <span className="shrink-0 tabular-nums text-(--color-text-secondary)">
              {b.objects.toLocaleString()} files · {formatBytes(b.bytes)}
            </span>
          </div>
        ))}
      </div>

      {!usage.accountWide && (
        <div className="flex gap-2 p-2.5 rounded-lg bg-amber-500/10 text-amber-600 dark:text-amber-400 text-[11px] leading-relaxed">
          <IconAlertTriangle size={14} className="shrink-0 mt-0.5" />
          <span>
            Only PrepArena's buckets are counted. Other R2 buckets in this Cloudflare account share the same 10 GB. Set
            the <code className="font-mono">CF_API_TOKEN</code> secret (Account Analytics: Read) to include them.
          </span>
        </div>
      )}
    </div>
  )
}
