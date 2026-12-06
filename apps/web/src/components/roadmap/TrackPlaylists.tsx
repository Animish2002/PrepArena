import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { IconBrandYoutube, IconFolder, IconLoader2, IconPlayerPlay, IconPlus } from '@tabler/icons-react'
import type { PlaylistSummary, RoadmapTrack } from '@preParena/shared'
import { apiErrorMessage } from '../../lib/api'
import { learningApi } from '../../lib/learning'
import ProgressBar from '../ui/ProgressBar'
import { fetchLibrary } from '../../lib/library'
import { groupCourses, type Course } from '../library/UploadedCourses'

/**
 * Videos for a track: the curated recommendations (one click to import) plus
 * any playlists already in the user's library under the track's subjects.
 */
export default function TrackPlaylists({ track }: { track: RoadmapTrack }) {
  const navigate = useNavigate()
  const [library, setLibrary] = useState<PlaylistSummary[] | null>(null)
  const [adding, setAdding] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  // Uploaded (R2) courses tagged with one of this track's subjects
  const [courses, setCourses] = useState<Course[]>([])

  useEffect(() => {
    learningApi
      .list()
      .then(setLibrary)
      .catch(() => setLibrary([]))
    fetchLibrary()
      .then((d) => {
        const subjects = track.subjects as string[]
        const mine = d.items.filter((i) => i.source === 'r2' && i.subject && subjects.includes(i.subject))
        setCourses(groupCourses(mine))
      })
      .catch(() => setCourses([]))
  }, [track])

  async function add(playlistId: string) {
    setAdding(playlistId)
    setError(null)
    try {
      await learningApi.add({ url: playlistId, subject: track.subjects[0] })
      navigate(`/learn/${playlistId}`)
    } catch (err) {
      setError(apiErrorMessage(err, 'Could not import that playlist'))
      setAdding(null)
    }
  }

  if (!library) return <div className="h-16 animate-pulse rounded-xl bg-(--color-border) opacity-40" />

  const owned = new Map(library.map((p) => [p.id, p]))
  const recommendedIds = new Set(track.playlists?.map((p) => p.id))
  const extra = library.filter((p) => !recommendedIds.has(p.id) && (track.subjects as string[]).includes(p.subject))
  const rows = [
    ...(track.playlists ?? []).map((r) => ({ id: r.id, title: r.title, channel: r.channel, summary: owned.get(r.id) })),
    ...extra.map((p) => ({ id: p.id, title: p.title, channel: p.channelTitle, summary: p })),
  ]

  if (rows.length === 0 && courses.length === 0) {
    return (
      <p className="text-sm text-(--color-text-secondary)">
        No videos yet.{' '}
        <Link to="/learn" className="text-(--color-accent) hover:underline">
          Add a playlist
        </Link>{' '}
        and file it under {track.title}.
      </p>
    )
  }

  return (
    <div className="space-y-2">
      {rows.map((row) => (
        <div key={row.id} className="flex items-center gap-3 p-3 rounded-xl border border-(--color-border)">
          <IconBrandYoutube size={20} className="text-red-500 shrink-0" />
          <div className="flex-1 min-w-0 space-y-1">
            <p className="text-sm text-(--color-text-primary) line-clamp-2 break-words">{row.title}</p>
            <p className="text-xs text-(--color-text-secondary) truncate">
              {row.channel}
              {row.summary && ` · ${row.summary.completedVideos}/${row.summary.totalVideos} videos`}
            </p>
            {row.summary && <ProgressBar value={row.summary.completedVideos} total={row.summary.totalVideos} size="h-1" />}
          </div>
          {row.summary ? (
            <Link
              to={`/learn/${row.id}`}
              className="shrink-0 flex items-center gap-1 text-xs font-semibold px-3 py-1.5 rounded-lg bg-(--color-accent) text-white hover:opacity-90"
            >
              <IconPlayerPlay size={12} />
              {row.summary.lastAccessedAt ? 'Continue' : 'Start'}
            </Link>
          ) : (
            <button
              onClick={() => add(row.id)}
              disabled={adding !== null}
              className="shrink-0 flex items-center gap-1 text-xs font-semibold px-3 py-1.5 rounded-lg border border-(--color-border) text-(--color-text-primary) hover:border-(--color-accent)/50 disabled:opacity-50"
            >
              {adding === row.id ? <IconLoader2 size={12} className="animate-spin" /> : <IconPlus size={12} />}
              Add to Learn
            </button>
          )}
        </div>
      ))}
      {courses.map((c) => (
        <div key={`r2:${c.name}`} className="flex items-center gap-3 p-3 rounded-xl border border-(--color-border)">
          <IconFolder size={20} className="text-(--color-accent) shrink-0" />
          <div className="flex-1 min-w-0 space-y-1">
            <p className="text-sm text-(--color-text-primary) line-clamp-2 break-words">{c.name}</p>
            <p className="text-xs text-(--color-text-secondary) truncate">
              Uploaded · {c.done}/{c.items.length} done
            </p>
            <ProgressBar value={c.done} total={c.items.length} size="h-1" />
          </div>
          <Link
            to={`/learn/item/${c.resume.id}`}
            className="shrink-0 flex items-center gap-1 text-xs font-semibold px-3 py-1.5 rounded-lg bg-(--color-accent) text-white hover:opacity-90"
          >
            <IconPlayerPlay size={12} />
            {c.lastTouched ? 'Continue' : 'Start'}
          </Link>
        </div>
      ))}
      {error && <p className="text-xs text-red-500">{error}</p>}
    </div>
  )
}
