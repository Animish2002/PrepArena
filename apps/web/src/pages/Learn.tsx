import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { motion } from 'motion/react'
import { IconBrandYoutube, IconLoader2, IconPlayerPlay, IconPlus, IconTrash } from '@tabler/icons-react'
import { singleVideoIdOf, type PlaylistSummary, type SubjectId } from '@preParena/shared'
import { apiErrorMessage } from '../lib/api'
import { formatClock, formatHours, learningApi } from '../lib/learning'
import { SUBJECTS, subjectLabel } from '../lib/subjects'
import ProgressBar from '../components/ui/ProgressBar'

function AddPlaylistForm({ onAdded }: { onAdded: (playlistId: string) => void }) {
  const [url, setUrl] = useState('')
  const [subject, setSubject] = useState<SubjectId>('java')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setSubmitting(true)
    setError(null)
    try {
      const playlist = await learningApi.add({ url, subject })
      setUrl('')
      onAdded(playlist.id)
    } catch (err) {
      setError(apiErrorMessage(err, 'Could not import that link'))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <form
      onSubmit={submit}
      className="p-4 bg-(--color-surface) border border-(--color-border) rounded-2xl space-y-3"
    >
      <label htmlFor="playlist-url" className="text-sm font-semibold text-(--color-text-primary)">
        Add a YouTube playlist or video
      </label>
      <div className="flex flex-col sm:flex-row gap-2">
        <input
          id="playlist-url"
          type="url"
          required
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="youtube.com/playlist?list=… or youtu.be/…"
          className="flex-1 min-w-0 px-3 py-2 text-sm rounded-xl border outline-none focus:border-(--color-accent)"
        />
        <select
          value={subject}
          onChange={(e) => setSubject(e.target.value as SubjectId)}
          aria-label="Subject"
          className="px-3 py-2 text-sm rounded-xl border outline-none focus:border-(--color-accent)"
        >
          {SUBJECTS.map((s) => (
            <option key={s.id} value={s.id}>
              {s.label}
            </option>
          ))}
        </select>
        <button
          type="submit"
          disabled={submitting}
          className="flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-semibold rounded-xl bg-(--color-accent) text-white hover:opacity-90 transition-opacity disabled:opacity-50"
        >
          {submitting ? <IconLoader2 size={16} className="animate-spin" /> : <IconPlus size={16} />}
          {submitting ? 'Importing…' : 'Add'}
        </button>
      </div>
      {error && <p className="text-xs text-red-500">{error}</p>}
    </form>
  )
}

function PlaylistCard({ playlist, onRemove }: { playlist: PlaylistSummary; onRemove: () => void }) {
  const done = playlist.totalVideos > 0 && playlist.completedVideos === playlist.totalVideos
  const isSingleVideo = singleVideoIdOf(playlist.id) !== null
  const status = done
    ? 'Completed'
    : isSingleVideo
      ? playlist.watchedSeconds > 0 ? 'In progress' : 'Not started'
      : `${playlist.completedVideos}/${playlist.totalVideos} done`

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      className="group flex flex-col bg-(--color-surface) border border-(--color-border) rounded-2xl overflow-hidden hover:border-(--color-accent)/40 transition-colors"
    >
      <Link to={`/learn/${playlist.id}`} className="relative block aspect-video bg-(--color-bg)">
        {playlist.thumbnailUrl ? (
          <img src={playlist.thumbnailUrl} alt="" loading="lazy" className="w-full h-full object-cover" />
        ) : (
          <IconBrandYoutube size={40} className="absolute inset-0 m-auto text-(--color-text-secondary)" />
        )}
        <span className="absolute bottom-2 right-2 text-[11px] font-semibold px-1.5 py-0.5 rounded-md bg-black/75 text-white">
          {isSingleVideo
            ? formatClock(playlist.totalSeconds)
            : `${playlist.totalVideos} ${playlist.totalVideos === 1 ? 'video' : 'videos'} · ${formatHours(playlist.totalSeconds)}`}
        </span>
      </Link>

      <div className="flex-1 flex flex-col gap-3 p-4">
        <div className="min-w-0">
          <Link
            to={`/learn/${playlist.id}`}
            className="text-sm font-semibold text-(--color-text-primary) line-clamp-2 hover:text-(--color-accent)"
          >
            {playlist.title}
          </Link>
          <p className="text-xs text-(--color-text-secondary) mt-1 truncate">
            {playlist.channelTitle} · {subjectLabel(playlist.subject)}
          </p>
        </div>

        <div className="mt-auto space-y-1.5">
          <ProgressBar value={playlist.completedVideos} total={playlist.totalVideos} />
          <p className="text-xs text-(--color-text-secondary)">
            {status}
            {playlist.watchedSeconds > 0 && ` · ${formatHours(playlist.watchedSeconds)} watched`}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Link
            to={`/learn/${playlist.id}`}
            className="flex-1 flex items-center justify-center gap-1.5 text-xs font-semibold px-3 py-2 rounded-xl bg-(--color-accent) text-white hover:opacity-90 transition-opacity"
          >
            <IconPlayerPlay size={14} />
            {playlist.lastAccessedAt ? 'Continue' : 'Start'}
          </Link>
          <button
            onClick={onRemove}
            title="Remove from library (watch history is kept)"
            aria-label={`Remove ${playlist.title}`}
            className="p-2 rounded-xl border border-(--color-border) text-(--color-text-secondary) hover:text-red-500 hover:border-red-500/40 transition-colors"
          >
            <IconTrash size={14} />
          </button>
        </div>
      </div>
    </motion.div>
  )
}

function CardSkeleton() {
  return (
    <div className="animate-pulse bg-(--color-surface) border border-(--color-border) rounded-2xl overflow-hidden">
      <div className="aspect-video bg-(--color-border) opacity-40" />
      <div className="p-4 space-y-2">
        <div className="h-4 bg-(--color-border) rounded w-3/4 opacity-40" />
        <div className="h-3 bg-(--color-border) rounded w-1/2 opacity-40" />
      </div>
    </div>
  )
}

export default function LearnPage() {
  const navigate = useNavigate()
  const [playlists, setPlaylists] = useState<PlaylistSummary[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    learningApi
      .list()
      .then(setPlaylists)
      .catch((err) => setError(apiErrorMessage(err, 'Could not load your playlists')))
      .finally(() => setLoading(false))
  }, [])

  async function remove(id: string) {
    const previous = playlists
    setPlaylists((ps) => ps.filter((p) => p.id !== id))
    try {
      await learningApi.remove(id)
    } catch (err) {
      setPlaylists(previous)
      setError(apiErrorMessage(err, 'Could not remove it from your library'))
    }
  }

  return (
    <div className="max-w-5xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-(--color-text-primary)">Learn</h1>
        <p className="text-sm text-(--color-text-secondary) mt-1">
          Video courses with progress saved as you watch
        </p>
      </div>

      <AddPlaylistForm onAdded={(id) => navigate(`/learn/${id}`)} />

      {error && <p className="text-sm text-red-500">{error}</p>}

      {loading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <CardSkeleton />
          <CardSkeleton />
          <CardSkeleton />
        </div>
      ) : playlists.length === 0 ? (
        <div className="flex flex-col items-center text-center py-16 gap-3">
          <IconBrandYoutube size={44} className="text-(--color-text-secondary)" />
          <p className="text-base font-semibold text-(--color-text-primary)">Nothing here yet</p>
          <p className="text-sm text-(--color-text-secondary) max-w-sm">
            Paste a playlist or video link above — for example a Java, Spring Boot or SQL course —
            and pick the subject it belongs to.
          </p>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {playlists.map((p) => (
            <PlaylistCard key={p.id} playlist={p} onRemove={() => remove(p.id)} />
          ))}
        </div>
      )}
    </div>
  )
}
