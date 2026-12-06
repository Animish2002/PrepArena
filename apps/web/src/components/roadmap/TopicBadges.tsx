import { IconCircle, IconCircleCheckFilled, IconCircleHalf2 } from '@tabler/icons-react'
import type { TopicDifficulty, TopicStatus } from '@preParena/shared'

const DIFFICULTY_STYLE: Record<TopicDifficulty, string> = {
  beginner: 'bg-emerald-500/10 text-emerald-500',
  intermediate: 'bg-amber-500/10 text-amber-500',
  advanced: 'bg-red-500/10 text-red-500',
}

export function DifficultyBadge({ difficulty }: { difficulty: TopicDifficulty }) {
  return (
    <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full capitalize ${DIFFICULTY_STYLE[difficulty]}`}>
      {difficulty}
    </span>
  )
}

const STATUS_LABEL: Record<TopicStatus, string> = {
  not_started: 'Not started',
  in_progress: 'In progress',
  completed: 'Completed',
}

export function StatusIcon({ status, size = 18 }: { status: TopicStatus; size?: number }) {
  if (status === 'completed') return <IconCircleCheckFilled size={size} className="text-emerald-500 shrink-0" aria-label="Completed" />
  if (status === 'in_progress') return <IconCircleHalf2 size={size} className="text-amber-500 shrink-0" aria-label="In progress" />
  return <IconCircle size={size} className="text-(--color-text-secondary) shrink-0" aria-label="Not started" />
}

export function StatusPicker({
  value,
  onChange,
  disabled,
}: {
  value: TopicStatus
  onChange: (status: TopicStatus) => void
  disabled?: boolean
}) {
  return (
    <div role="radiogroup" aria-label="Topic status" className="inline-flex p-0.5 rounded-xl border border-(--color-border) bg-(--color-bg)">
      {(Object.keys(STATUS_LABEL) as TopicStatus[]).map((status) => (
        <button
          key={status}
          role="radio"
          aria-checked={value === status}
          disabled={disabled}
          onClick={() => value !== status && onChange(status)}
          className={[
            'flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg transition-colors disabled:opacity-60',
            value === status
              ? 'bg-(--color-surface) text-(--color-text-primary) shadow-sm'
              : 'text-(--color-text-secondary) hover:text-(--color-text-primary)',
          ].join(' ')}
        >
          <StatusIcon status={status} size={14} />
          {STATUS_LABEL[status]}
        </button>
      ))}
    </div>
  )
}
