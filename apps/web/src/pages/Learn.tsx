import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { motion } from 'motion/react'
import { IconBrandYoutube, IconFolder, IconLoader2, IconPlayerPlay, IconPlus, IconSettings, IconTrash, IconTrophy, IconNotebook } from '@tabler/icons-react'
import { singleVideoIdOf, type PlaylistSummary, type SubjectId } from '@preParena/shared'
import { apiErrorMessage } from '../lib/api'
import { formatClock, formatHours, learningApi } from '../lib/learning'
import { SUBJECTS, subjectLabel } from '../lib/subjects'
import ProgressBar from '../components/ui/ProgressBar'
import AdminPanel from '../components/library/AdminPanel'
import { CourseCard, useCourses } from '../components/library/UploadedCourses'
import { fetchLibrary, type LibraryItem } from '../lib/library'
import LearnHero, { type LearnStats } from '../components/learn/LearnHero'
import { todayCount } from '../lib/celebrate'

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
      whileHover={{ y: -4 }}
      transition={{ type: 'spring', damping: 20, stiffness: 300 }}
      className={`group flex flex-col bg-(--color-surface) border rounded-2xl overflow-hidden transition-[border-color,box-shadow] duration-300 hover:shadow-[0_12px_40px_-12px_rgba(99,102,241,0.45)] ${
        done ? 'pa-ring border-emerald-500/30' : 'border-(--color-border) hover:border-(--color-accent)/40'
      }`}
      style={done ? { ['--pa-ring-color' as string]: '#34d399' } : undefined}
    >
      <Link to={`/learn/${playlist.id}`} className="relative block aspect-video bg-(--color-bg) overflow-hidden">
        {playlist.thumbnailUrl ? (
          <img
            src={playlist.thumbnailUrl}
            alt=""
            loading="lazy"
            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
          />
        ) : (
          <IconBrandYoutube size={40} className="absolute inset-0 m-auto text-(--color-text-secondary)" />
        )}
        <span className="absolute inset-0 bg-linear-to-t from-black/50 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity" />
        <span className="absolute inset-0 m-auto w-12 h-12 rounded-full bg-white/90 text-zinc-900 flex items-center justify-center scale-75 opacity-0 group-hover:scale-100 group-hover:opacity-100 transition-all duration-300 shadow-xl">
          <IconPlayerPlay size={20} className="ml-0.5" />
        </span>
        {done && (
          <span className="absolute top-2 left-2 flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500 text-white shadow-[0_0_14px_rgba(52,211,153,0.8)]">
            <IconTrophy size={11} /> Completed
          </span>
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

  // Uploaded (R2) videos and notes, grouped into courses by folder
  const [uploads, setUploads] = useState<LibraryItem[] | null>(null)
  const [isAdmin, setIsAdmin] = useState(false)
  const [manageOpen, setManageOpen] = useState(false)
  const courses = useCourses(uploads)

  const stats = useMemo<LearnStats | null>(() => {
    if (loading || uploads === null) return null
    const localWatched = uploads.reduce(
      (sum, i) => sum + (Number(localStorage.getItem(`preparena_watch_${i.id}`)) || 0),
      0,
    )
    const ytDone = playlists.filter((p) => p.totalVideos > 0 && p.completedVideos === p.totalVideos).length
    const upDone = courses.filter((c) => c.done === c.items.length).length
    return {
      lecturesDone: playlists.reduce((s, p) => s + p.completedVideos, 0) + courses.reduce((s, c) => s + c.done, 0),
      lecturesTotal: playlists.reduce((s, p) => s + p.totalVideos, 0) + courses.reduce((s, c) => s + c.items.length, 0),
      secondsWatched: playlists.reduce((s, p) => s + p.watchedSeconds, 0) + localWatched,
      coursesInProgress:
        playlists.filter((p) => p.watchedSeconds > 0 && p.completedVideos < p.totalVideos).length +
        courses.filter((c) => c.lastTouched > 0 && c.done < c.items.length).length,
      coursesDone: ytDone + upDone,
      doneToday: todayCount(),
    }
  }, [loading, uploads, playlists, courses])

  const loadUploads = useCallback(() => {
    fetchLibrary()
      .then((d) => {
        setUploads(d.items.filter((i) => i.source === 'r2'))
        setIsAdmin(d.isAdmin)
      })
      .catch(() => setUploads([]))
  }, [])

  useEffect(() => {
    learningApi
      .list()
      .then(setPlaylists)
      .catch((err) => setError(apiErrorMessage(err, 'Could not load your playlists')))
      .finally(() => setLoading(false))
    loadUploads()
  }, [loadUploads])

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
    <div className="max-w-6xl space-y-6">
      <LearnHero
        stats={stats}
        action={
          <div className="flex gap-2">
            <Link
              to="/notes"
              className="flex items-center justify-center gap-1.5 px-3.5 py-2 text-sm font-semibold rounded-xl border border-(--color-border) bg-(--color-surface)/80 backdrop-blur text-(--color-text-primary) hover:border-(--color-accent)/50 transition-colors"
            >
              <IconNotebook size={16} /> <span className="hidden sm:inline">My notes</span>
            </Link>
          {isAdmin ? (
            <button
              onClick={() => setManageOpen(true)}
              className="flex items-center justify-center gap-1.5 px-3.5 py-2 text-sm font-semibold rounded-xl border border-(--color-border) bg-(--color-surface)/80 backdrop-blur text-(--color-text-primary) hover:border-(--color-accent)/50 transition-colors"
            >
              <IconSettings size={16} /> <span className="hidden sm:inline">Manage uploads</span>
            </button>
          ) : null}
          </div>
        }
      />

      <AddPlaylistForm onAdded={(id) => navigate(`/learn/${id}`)} />

      {error && <p className="text-sm text-red-500">{error}</p>}

      <h2 className="flex items-center gap-2 text-sm font-semibold text-(--color-text-primary)">
        <IconBrandYoutube size={18} className="text-red-500" /> YouTube
        {!loading && <span className="text-xs font-normal text-(--color-text-secondary)">{playlists.length}</span>}
      </h2>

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

      {/* ── Uploaded videos & notes (Cloudflare R2) ─────────────────────────── */}
      {(courses.length > 0 || isAdmin) && (
        <section className="space-y-3 pt-2">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-(--color-text-primary)">
            <IconFolder size={18} className="text-(--color-accent)" /> Uploaded videos & notes
            {uploads && <span className="text-xs font-normal text-(--color-text-secondary)">{courses.length}</span>}
          </h2>
          {uploads === null ? (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <CardSkeleton />
            </div>
          ) : courses.length === 0 ? (
            <button
              onClick={() => setManageOpen(true)}
              className="w-full p-6 rounded-2xl border-2 border-dashed border-(--color-border) text-sm text-(--color-text-secondary) hover:border-(--color-accent)/50 hover:text-(--color-text-primary) transition-colors"
            >
              Upload videos or PDF / Word / Markdown / text notes, or add files already in your R2 bucket.
            </button>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {courses.map((c) => (
                <CourseCard key={c.name} course={c} />
              ))}
            </div>
          )}
        </section>
      )}

      {isAdmin && (
        <AdminPanel
          open={manageOpen}
          onClose={() => setManageOpen(false)}
          collections={courses.map((c) => c.name)}
          onChanged={loadUploads}
        />
      )}
    </div>
  )
}
