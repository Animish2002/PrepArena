import { Link } from 'react-router-dom'
import { motion } from 'motion/react'
import { IconChevronRight } from '@tabler/icons-react'
import { ROADMAP } from '@preParena/shared'
import { useRoadmapProgress } from '../hooks/useRoadmapProgress'
import { trackCounts } from '../lib/roadmap'
import ProgressBar from '../components/ui/ProgressBar'

export default function RoadmapPage() {
  const { progress, error } = useRoadmapProgress()

  const totals = ROADMAP.reduce(
    (acc, track) => {
      const c = trackCounts(track, progress)
      return { total: acc.total + c.total, completed: acc.completed + c.completed, inProgress: acc.inProgress + c.inProgress }
    },
    { total: 0, completed: 0, inProgress: 0 },
  )

  return (
    <div className="max-w-5xl space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end gap-4">
        <div className="flex-1">
          <h1 className="text-2xl font-bold text-(--color-text-primary)">Roadmap</h1>
          <p className="text-sm text-(--color-text-secondary) mt-1">
            Everything to cover for a Java backend / full-stack role, topic by topic
          </p>
        </div>
        <div className="sm:w-64 space-y-1.5">
          <p className="text-xs text-(--color-text-secondary)">
            <span className="text-(--color-text-primary) font-semibold">{totals.completed}</span> of {totals.total} topics
            completed · {totals.inProgress} in progress
          </p>
          <ProgressBar value={totals.completed} total={totals.total} size="h-2" />
        </div>
      </div>

      {error && <p className="text-sm text-red-500">{error}</p>}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {ROADMAP.map((track, i) => {
          const c = trackCounts(track, progress)
          return (
            <motion.div
              key={track.id}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0, transition: { delay: i * 0.03 } }}
            >
              <Link
                to={`/roadmap/${track.id}`}
                className="group flex flex-col h-full gap-3 p-4 bg-(--color-surface) border border-(--color-border) rounded-2xl hover:border-(--color-accent)/40 transition-colors"
              >
                <div className="flex items-start gap-2">
                  <h2 className="flex-1 text-sm font-semibold text-(--color-text-primary) group-hover:text-(--color-accent)">
                    {track.title}
                  </h2>
                  <IconChevronRight size={16} className="text-(--color-text-secondary) shrink-0" />
                </div>
                <p className="text-xs text-(--color-text-secondary) leading-relaxed line-clamp-3">{track.description}</p>
                <div className="mt-auto space-y-1.5">
                  <ProgressBar value={c.completed} total={c.total} />
                  <p className="text-xs text-(--color-text-secondary)">
                    {c.completed}/{c.total} topics{c.inProgress > 0 && ` · ${c.inProgress} in progress`}
                  </p>
                </div>
              </Link>
            </motion.div>
          )
        })}
      </div>
    </div>
  )
}
