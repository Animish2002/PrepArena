import { Link, Navigate, useParams } from 'react-router-dom'
import { IconArrowLeft, IconNote } from '@tabler/icons-react'
import { findTopic, findTrack, summariseTopicQuestions, type Tally } from '@preParena/shared'
import { useRoadmapProgress } from '../hooks/useRoadmapProgress'
import { statusOf, trackCounts } from '../lib/roadmap'
import { DifficultyBadge, StatusIcon } from '../components/roadmap/TopicBadges'
import TrackPlaylists from '../components/roadmap/TrackPlaylists'
import ProgressBar from '../components/ui/ProgressBar'

function TallyText({ label, tally }: { label: string; tally: Tally }) {
  if (tally.total === 0) return null
  return (
    <span>
      {label} {tally.solved}/{tally.total}
    </span>
  )
}

export default function RoadmapTrackPage() {
  const { trackId = '' } = useParams()
  const track = findTrack(trackId)
  const { progress, error } = useRoadmapProgress()

  if (!track) return <Navigate to="/roadmap" replace />
  const counts = trackCounts(track, progress)

  return (
    <div className="max-w-4xl space-y-6">
      <Link
        to="/roadmap"
        className="inline-flex items-center gap-1.5 text-sm text-(--color-text-secondary) hover:text-(--color-text-primary)"
      >
        <IconArrowLeft size={16} />
        Roadmap
      </Link>

      <div className="space-y-3">
        <h1 className="text-2xl font-bold text-(--color-text-primary)">{track.title}</h1>
        <p className="text-sm text-(--color-text-secondary)">{track.description}</p>
        <div className="max-w-sm space-y-1.5">
          <ProgressBar value={counts.completed} total={counts.total} size="h-2" />
          <p className="text-xs text-(--color-text-secondary)">
            {counts.completed}/{counts.total} topics completed
            {counts.inProgress > 0 && ` · ${counts.inProgress} in progress`}
          </p>
        </div>
      </div>

      <section className="space-y-3">
        <h2 className="text-sm font-semibold text-(--color-text-primary)">Videos</h2>
        <TrackPlaylists track={track} />
      </section>

      <section className="space-y-3">
        <h2 className="text-sm font-semibold text-(--color-text-primary)">Topics</h2>
        {error && <p className="text-sm text-red-500">{error}</p>}
        <ol className="space-y-2">
          {track.topics.map((topic) => {
            const status = statusOf(progress, topic.id)
            const questions = progress ? summariseTopicQuestions(topic, progress.questionStats) : null
            const pendingPrereqs = (topic.prerequisites ?? []).filter((id) => statusOf(progress, id) !== 'completed')

            return (
              <li key={topic.id}>
                <Link
                  to={`/roadmap/${track.id}/${topic.id}`}
                  className="flex items-start gap-3 p-4 bg-(--color-surface) border border-(--color-border) rounded-2xl hover:border-(--color-accent)/40 transition-colors"
                >
                  <span className="pt-0.5">
                    <StatusIcon status={status} />
                  </span>
                  <span className="flex-1 min-w-0 space-y-1">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-(--color-text-primary)">{topic.title}</span>
                      <DifficultyBadge difficulty={topic.difficulty} />
                      {progress?.topics[topic.id]?.hasNotes && (
                        <IconNote size={14} className="text-(--color-text-secondary)" aria-label="Has notes" />
                      )}
                    </span>
                    <span className="block text-xs text-(--color-text-secondary) leading-relaxed">{topic.summary}</span>
                    {questions && (questions.interview.total > 0 || questions.practice.total > 0) && (
                      <span className="flex gap-3 text-xs text-(--color-text-secondary)">
                        <TallyText label="Interview Qs" tally={questions.interview} />
                        <TallyText label="Practice" tally={questions.practice} />
                      </span>
                    )}
                    {pendingPrereqs.length > 0 && (
                      <span className="block text-xs text-amber-500/90">
                        Before this: {pendingPrereqs.map((id) => findTopic(id)?.topic.title ?? id).join(', ')}
                      </span>
                    )}
                  </span>
                </Link>
              </li>
            )
          })}
        </ol>
      </section>
    </div>
  )
}
