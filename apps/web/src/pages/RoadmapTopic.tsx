import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Link, Navigate, useParams } from 'react-router-dom'
import {
  IconArrowLeft,
  IconChevronRight,
  IconExternalLink,
  IconLoader2,
  IconPlus,
  IconPointFilled,
  IconTrash,
} from '@tabler/icons-react'
import { findTopic, summariseTopicQuestions, type TopicDetailResponse, type TopicStatus } from '@preParena/shared'
import { apiErrorMessage } from '../lib/api'
import { problemsLink, roadmapApi, statusOf } from '../lib/roadmap'
import { subjectLabel } from '../lib/subjects'
import { useRoadmapProgress } from '../hooks/useRoadmapProgress'
import { DifficultyBadge, StatusIcon, StatusPicker } from '../components/roadmap/TopicBadges'
import TrackPlaylists from '../components/roadmap/TrackPlaylists'
import ProgressBar from '../components/ui/ProgressBar'
import { celebrateItem, noteUndone } from '../lib/celebrate'
import { feedback } from '../store/feedbackStore'

const NOTES_SAVE_DELAY_MS = 800

function Section({ title, children, aside }: { title: string; children: ReactNode; aside?: ReactNode }) {
  return (
    <section className="p-4 bg-(--color-surface) border border-(--color-border) rounded-2xl space-y-3">
      <div className="flex items-center gap-2">
        <h2 className="flex-1 text-sm font-semibold text-(--color-text-primary)">{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  )
}

/** Notes textarea that saves itself shortly after typing stops, and on leaving the page. */
function NotesEditor({
  topicId,
  initial,
  onTextChange,
}: {
  topicId: string
  initial: string
  onTextChange?: (value: string) => void
}) {
  const [notes, setNotes] = useState(initial)
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')
  const pending = useRef<string | null>(null)
  const timer = useRef<number | undefined>(undefined)

  const save = useRef(async (value: string) => {
    pending.current = null
    setState('saving')
    try {
      await roadmapApi.update(topicId, { notes: value })
      setState('saved')
    } catch {
      setState('error')
    }
  }).current

  useEffect(
    () => () => {
      window.clearTimeout(timer.current)
      if (pending.current !== null) void save(pending.current)
    },
    [save],
  )

  function onChange(value: string) {
    setNotes(value)
    onTextChange?.(value)
    pending.current = value
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => void save(value), NOTES_SAVE_DELAY_MS)
  }

  const label = { idle: '', saving: 'Saving…', saved: 'Saved', error: 'Not saved — keep typing to retry' }[state]

  return (
    <Section title="My notes" aside={<span className={`text-xs ${state === 'error' ? 'text-red-500' : 'text-(--color-text-secondary)'}`}>{label}</span>}>
      <textarea
        value={notes}
        onChange={(e) => onChange(e.target.value)}
        maxLength={20_000}
        rows={8}
        placeholder="Explain it in your own words, note gotchas, paste a snippet you want to remember…"
        className="w-full px-3 py-2 text-sm rounded-xl border outline-none focus:border-(--color-accent) resize-y leading-relaxed"
      />
    </Section>
  )
}

function ResourcesSection({
  topicId,
  docs,
  detail,
  onChange,
}: {
  topicId: string
  docs: { title: string; url: string }[]
  detail: TopicDetailResponse
  onChange: (resources: TopicDetailResponse['resources']) => void
}) {
  const [url, setUrl] = useState('')
  const [title, setTitle] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function add(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const resource = await roadmapApi.addResource(topicId, { url, title: title || undefined })
      onChange([...detail.resources, resource])
      setUrl('')
      setTitle('')
    } catch (err) {
      setError(apiErrorMessage(err, 'Could not save that link'))
    } finally {
      setBusy(false)
    }
  }

  async function remove(id: string) {
    const previous = detail.resources
    onChange(previous.filter((r) => r.id !== id))
    try {
      await roadmapApi.removeResource(id)
    } catch (err) {
      onChange(previous)
      setError(apiErrorMessage(err, 'Could not remove that link'))
    }
  }

  const linkClass = 'flex-1 min-w-0 flex items-center gap-1.5 text-sm text-(--color-text-primary) hover:text-(--color-accent)'

  return (
    <Section title="Reading">
      <ul className="space-y-1.5">
        {docs.map((d) => (
          <li key={d.url}>
            <a href={d.url} target="_blank" rel="noopener noreferrer" className={linkClass}>
              <IconExternalLink size={14} className="shrink-0 text-(--color-text-secondary)" />
              <span className="truncate">{d.title}</span>
            </a>
          </li>
        ))}
        {detail.resources.map((r) => (
          <li key={r.id} className="flex items-center gap-2">
            <a href={r.url} target="_blank" rel="noopener noreferrer" className={linkClass}>
              <IconExternalLink size={14} className="shrink-0 text-(--color-accent)" />
              <span className="truncate">{r.title}</span>
            </a>
            <button
              onClick={() => remove(r.id)}
              aria-label={`Remove ${r.title}`}
              className="p-1 text-(--color-text-secondary) hover:text-red-500"
            >
              <IconTrash size={14} />
            </button>
          </li>
        ))}
      </ul>

      <form onSubmit={add} className="space-y-2 pt-2 border-t border-(--color-border)">
        <p className="text-xs text-(--color-text-secondary)">Save your own link to this topic</p>
        <input
          type="url"
          required
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="https://…"
          aria-label="Link URL"
          className="w-full px-3 py-2 text-sm rounded-xl border outline-none focus:border-(--color-accent)"
        />
        <div className="flex gap-2">
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={200}
            placeholder="Title (optional)"
            aria-label="Link title"
            className="flex-1 min-w-0 px-3 py-2 text-sm rounded-xl border outline-none focus:border-(--color-accent)"
          />
          <button
            type="submit"
            disabled={busy}
            className="flex items-center gap-1 px-3 py-2 text-xs font-semibold rounded-xl bg-(--color-accent) text-white hover:opacity-90 disabled:opacity-50"
          >
            {busy ? <IconLoader2 size={14} className="animate-spin" /> : <IconPlus size={14} />}
            Save
          </button>
        </div>
        {error && <p className="text-xs text-red-500">{error}</p>}
      </form>
    </Section>
  )
}

export default function RoadmapTopicPage() {
  const { trackId = '', topicId = '' } = useParams()
  const found = findTopic(topicId)
  const { progress } = useRoadmapProgress()
  const [detail, setDetail] = useState<TopicDetailResponse | null>(null)
  // Live notes text (the editor keeps its own state) for the completion check
  const notesRef = useRef<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [savingStatus, setSavingStatus] = useState(false)

  useEffect(() => {
    if (!found) return
    setDetail(null)
    roadmapApi
      .topic(topicId)
      .then(setDetail)
      .catch((err) => setError(apiErrorMessage(err, 'Could not load this topic')))
  }, [topicId, found])

  if (!found || found.track.id !== trackId) return <Navigate to="/roadmap" replace />
  const { topic, track } = found

  async function changeStatus(status: TopicStatus) {
    if (!detail) return
    const previous = detail.status
    setDetail({ ...detail, status })
    setSavingStatus(true)
    try {
      const saved = await roadmapApi.update(topic.id, { status })
      setDetail((d) => d && { ...d, status: saved.status, completedAt: saved.completedAt })
      if (saved.status === 'completed' && previous !== 'completed') {
        // Completing without a single note is allowed, but called out
        if (!(notesRef.current ?? detail.notes).trim()) {
          feedback.push({
            tone: 'warn',
            title: `${topic.title} marked complete`,
            detail: 'No notes yet. Write 3 lines in your own words, it is the fastest way to know you really get it.',
            duration: 6000,
          })
        } else {
          celebrateItem({ title: topic.title, kind: 'note' })
        }
      } else if (previous === 'completed' && saved.status !== 'completed') {
        noteUndone(topic.title)
      }
    } catch (err) {
      setDetail((d) => d && { ...d, status: previous })
      setError(apiErrorMessage(err, 'Could not update the status'))
    } finally {
      setSavingStatus(false)
    }
  }

  const questions = progress ? summariseTopicQuestions(topic, progress.questionStats) : null

  return (
    <div className="max-w-6xl space-y-5">
      <Link
        to={`/roadmap/${track.id}`}
        className="inline-flex items-center gap-1.5 text-sm text-(--color-text-secondary) hover:text-(--color-text-primary)"
      >
        <IconArrowLeft size={16} />
        {track.title}
      </Link>

      <header className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-bold text-(--color-text-primary)">{topic.title}</h1>
          <DifficultyBadge difficulty={topic.difficulty} />
        </div>
        <p className="text-sm text-(--color-text-secondary) max-w-3xl">{topic.summary}</p>
        {detail ? (
          <StatusPicker value={detail.status} onChange={changeStatus} disabled={savingStatus} />
        ) : (
          <div className="h-9 w-80 max-w-full animate-pulse rounded-xl bg-(--color-border) opacity-40" />
        )}
        {error && <p className="text-sm text-red-500">{error}</p>}
      </header>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-4 min-w-0">
          <Section title="Be able to explain">
            <ul className="space-y-2">
              {topic.keyPoints.map((point) => (
                <li key={point} className="flex gap-2 text-sm text-(--color-text-primary) leading-relaxed">
                  <IconPointFilled size={14} className="mt-1 shrink-0 text-(--color-accent)" />
                  {point}
                </li>
              ))}
            </ul>
          </Section>

          <Section title="Questions">
            {!questions ? (
              <div className="h-10 animate-pulse rounded-lg bg-(--color-border) opacity-40" />
            ) : questions.groups.length === 0 ? (
              <p className="text-sm text-(--color-text-secondary)">
                No questions in the bank for this topic yet — use the key points above to self-test, and keep notes.
              </p>
            ) : (
              <>
                <div className="grid grid-cols-2 gap-3">
                  {[
                    { label: 'Interview questions', tally: questions.interview },
                    { label: 'Practice (MCQ / coding)', tally: questions.practice },
                  ].map(({ label, tally }) => (
                    <div key={label} className="p-3 rounded-xl bg-(--color-bg) space-y-1.5">
                      <p className="text-xs text-(--color-text-secondary)">{label}</p>
                      <p className="text-lg font-semibold text-(--color-text-primary) tabular-nums">
                        {tally.solved}
                        <span className="text-sm text-(--color-text-secondary) font-normal">/{tally.total}</span>
                      </p>
                      <ProgressBar value={tally.solved} total={tally.total} size="h-1" />
                    </div>
                  ))}
                </div>
                <ul className="divide-y divide-(--color-border)">
                  {questions.groups.map((g) => (
                    <li key={`${g.subject}/${g.topic}`}>
                      <Link
                        to={problemsLink(g.subject, g.topic)}
                        className="flex items-center gap-2 py-2 text-sm hover:text-(--color-accent)"
                      >
                        <span className="flex-1 min-w-0 truncate text-(--color-text-primary)">
                          {g.topic} <span className="text-(--color-text-secondary)">· {subjectLabel(g.subject)}</span>
                        </span>
                        <span className="text-xs tabular-nums text-(--color-text-secondary)">
                          {g.solved}/{g.total}
                        </span>
                        <IconChevronRight size={14} className="text-(--color-text-secondary)" />
                      </Link>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </Section>

          {detail && (
            <NotesEditor
              key={topic.id}
              topicId={topic.id}
              initial={detail.notes}
              onTextChange={(v) => (notesRef.current = v)}
            />
          )}
        </div>

        <div className="space-y-4 min-w-0">
          {topic.prerequisites && topic.prerequisites.length > 0 && (
            <Section title="Prerequisites">
              <ul className="space-y-1.5">
                {topic.prerequisites.map((id) => {
                  const pre = findTopic(id)
                  if (!pre) return null
                  return (
                    <li key={id}>
                      <Link
                        to={`/roadmap/${pre.track.id}/${id}`}
                        className="flex items-center gap-2 text-sm text-(--color-text-primary) hover:text-(--color-accent)"
                      >
                        <StatusIcon status={statusOf(progress, id)} size={16} />
                        {pre.topic.title}
                      </Link>
                    </li>
                  )
                })}
              </ul>
            </Section>
          )}

          {detail ? (
            <ResourcesSection
              topicId={topic.id}
              docs={topic.docs}
              detail={detail}
              onChange={(resources) => setDetail((d) => d && { ...d, resources })}
            />
          ) : (
            <div className="h-40 animate-pulse rounded-2xl bg-(--color-border) opacity-40" />
          )}

          <Section title="Videos">
            <TrackPlaylists track={track} />
          </Section>
        </div>
      </div>
    </div>
  )
}
