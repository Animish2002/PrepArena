import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import {
  IconAlertTriangle,
  IconArrowLeft,
  IconCircleCheck,
  IconCircleCheckFilled,
  IconPlayerSkipBack,
  IconPlayerSkipForward,
} from '@tabler/icons-react'
import { singleVideoIdOf, type PlaylistDetail, type PlaylistVideo, type SaveProgressRequest } from '@preParena/shared'
import { apiErrorMessage } from '../lib/api'
import { formatClock, formatHours, isPlayable, learningApi, resumeVideo, startPosition } from '../lib/learning'
import { subjectLabel } from '../lib/subjects'
import { useYouTubePlayer, type ProgressReport } from '../hooks/useYouTubePlayer'
import { useFocusBreakWatch } from '../hooks/useFocusBreakWatch'
import ProgressBar from '../components/ui/ProgressBar'
import VideoNotesPanel from '../components/notes/VideoNotesPanel'
import { HONEST_WATCH_RATIO, celebrateProgress, confirmSkimmedComplete, noteUndone } from '../lib/celebrate'

const UNAVAILABLE_LABEL: Record<string, string> = {
  unavailable: 'Private or deleted',
  not_embeddable: 'Embedding disabled by owner',
}

const PLAYER_ERROR_LABEL: Record<number, string> = {
  100: 'This video was removed or made private.',
  101: 'The owner does not allow this video to be played outside YouTube.',
  150: 'The owner does not allow this video to be played outside YouTube.',
}

function VideoRow({ video, active, onSelect }: { video: PlaylistVideo; active: boolean; onSelect: () => void }) {
  const playable = isPlayable(video)
  const p = video.progress
  const pct = p && video.durationSeconds > 0 ? Math.min(100, (p.maxPositionSeconds / video.durationSeconds) * 100) : 0

  return (
    <button
      onClick={onSelect}
      disabled={!playable}
      data-video-id={video.id}
      className={[
        'w-full flex items-start gap-3 px-3 py-2.5 text-left rounded-xl transition-colors',
        active ? 'bg-(--color-accent)/10' : 'hover:bg-(--color-bg)',
        playable ? '' : 'opacity-45 cursor-not-allowed',
      ].join(' ')}
    >
      <span className="w-6 shrink-0 pt-0.5 text-xs tabular-nums text-(--color-text-secondary) text-center">
        {p?.completed ? (
          <IconCircleCheckFilled size={16} className="text-emerald-500 mx-auto" />
        ) : (
          video.position + 1
        )}
      </span>
      <span className="flex-1 min-w-0">
        <span
          className={`block text-sm line-clamp-2 ${active ? 'text-(--color-accent) font-medium' : 'text-(--color-text-primary)'}`}
        >
          {video.title}
        </span>
        <span className="block text-xs text-(--color-text-secondary) mt-0.5">
          {playable ? formatClock(video.durationSeconds) : UNAVAILABLE_LABEL[video.availability]}
        </span>
        {pct > 0 && !p?.completed && (
          <span className="block h-1 mt-1.5 rounded-full bg-(--color-border) overflow-hidden">
            <span className="block h-full bg-(--color-accent)" style={{ width: `${pct}%` }} />
          </span>
        )}
      </span>
    </button>
  )
}

export default function PlaylistPlayerPage() {
  const { playlistId = '' } = useParams()
  // ?v=<videoId>&t=<seconds>: opened from a note's timestamp
  const [params] = useSearchParams()
  const linkStart = useRef<{ v: string | null; t: number | null }>({
    v: params.get('v'),
    t: params.get('t') !== null ? Number(params.get('t')) : null,
  })
  const [playlist, setPlaylist] = useState<PlaylistDetail | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [currentId, setCurrentId] = useState<string | null>(null)
  const [playerErrors, setPlayerErrors] = useState<Record<string, number>>({})
  const [saveFailed, setSaveFailed] = useState(false)
  const [playing, setPlaying] = useState<boolean | null>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const completeBtnRef = useRef<HTMLButtonElement>(null)
  // Latest playlist for comparing before/after inside async saves
  const playlistRef = useRef<PlaylistDetail | null>(null)
  playlistRef.current = playlist

  useEffect(() => {
    learningApi
      .get(playlistId)
      .then((detail) => {
        setPlaylist(detail)
        const linked = detail.videos.find((v) => v.id === linkStart.current.v && isPlayable(v))
        setCurrentId(linked?.id ?? resumeVideo(detail.videos)?.id ?? null)
      })
      .catch((err) => setLoadError(apiErrorMessage(err, 'Could not load this playlist')))
  }, [playlistId])

  // A one-video entry needs no list or prev/next controls
  const isSingleVideo = singleVideoIdOf(playlistId) !== null
  const videos = useMemo(() => playlist?.videos ?? [], [playlist])
  const playable = useMemo(() => videos.filter(isPlayable), [videos])
  const current = videos.find((v) => v.id === currentId)
  const currentIndex = playable.findIndex((v) => v.id === currentId)
  const completedCount = playable.filter((v) => v.progress?.completed).length
  const watchedSeconds = playable.reduce((sum, v) => sum + (v.progress?.watchedSeconds ?? 0), 0)

  const save = useCallback(
    (videoId: string, body: Omit<SaveProgressRequest, 'playlistId'>) => {
      learningApi
        .saveProgress(videoId, { playlistId, ...body })
        .then((progress) => {
          setSaveFailed(false)
          // Celebrate real completions; acknowledge un-marking
          const pl = playlistRef.current
          const before = pl?.videos.find((v) => v.id === videoId)
          const wasDone = !!before?.progress?.completed
          if (pl && before && !wasDone && progress.completed) {
            const list = pl.videos.filter(isPlayable)
            const doneBefore = list.filter((v) => v.progress?.completed).length
            celebrateProgress({
              title: before.title,
              course: pl.title,
              doneBefore,
              doneAfter: doneBefore + 1,
              total: list.length,
              from: completeBtnRef.current,
            })
          } else if (before && wasDone && !progress.completed) {
            noteUndone(before.title)
          }
          setPlaylist((pl) =>
            pl && { ...pl, videos: pl.videos.map((v) => (v.id === videoId ? { ...v, progress } : v)) },
          )
        })
        .catch(() => setSaveFailed(true))
    },
    [playlistId],
  )

  const goTo = useCallback(
    (offset: number) => {
      const next = playable[currentIndex + offset]
      if (next) setCurrentId(next.id)
    },
    [playable, currentIndex],
  )

  // the link's start time applies once; switching videos clears it
  useEffect(() => {
    if (currentId && linkStart.current.v && currentId !== linkStart.current.v) linkStart.current.t = null
  }, [currentId])
  const linkedStart =
    current && linkStart.current.t !== null && current.id === (linkStart.current.v ?? current.id) ? linkStart.current.t : null
  const { loadError: playerLoadError, getCurrentTime, seekTo } = useYouTubePlayer(containerRef, {
    videoId: currentId,
    startSeconds: linkedStart ?? (current ? startPosition(current) : 0),
    onReport: ({ videoId, positionSeconds, watchedSeconds }: ProgressReport) =>
      save(videoId, { positionSeconds, watchedSeconds }),
    onEnded: () => goTo(1),
    onError: (videoId, code) => setPlayerErrors((e) => ({ ...e, [videoId]: code })),
    onPlayingChange: setPlaying,
  })
  useFocusBreakWatch(playing)

  // Keep the active row visible in the list
  useEffect(() => {
    if (currentId) {
      document.querySelector(`[data-video-id="${currentId}"]`)?.scrollIntoView({ block: 'nearest' })
    }
  }, [currentId])

  if (loadError) {
    return (
      <div className="max-w-xl space-y-3">
        <p className="text-sm text-red-500">{loadError}</p>
        <Link to="/learn" className="text-sm text-(--color-accent) hover:underline">
          Back to your playlists
        </Link>
      </div>
    )
  }

  const playerError = (currentId && playerErrors[currentId]) || null
  const isCompleted = current?.progress?.completed ?? false

  return (
    <div className="max-w-7xl space-y-4">
      <Link
        to="/learn"
        className="inline-flex items-center gap-1.5 text-sm text-(--color-text-secondary) hover:text-(--color-text-primary)"
      >
        <IconArrowLeft size={16} />
        Playlists
      </Link>

      <div className={`grid grid-cols-1 gap-4 ${isSingleVideo ? 'max-w-5xl' : 'lg:grid-cols-[minmax(0,1fr)_380px]'}`}>
        {/* Player + current video */}
        <section className="space-y-3 min-w-0">
          <div className="relative aspect-video rounded-2xl overflow-hidden bg-black">
            {/* The YouTube iframe is mounted into this node; React leaves its children alone */}
            <div ref={containerRef} className="absolute inset-0" />
            {(playerError || playerLoadError) && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center bg-black/85 text-white">
                <IconAlertTriangle size={28} className="text-amber-400" />
                <p className="text-sm max-w-sm">
                  {playerLoadError ?? PLAYER_ERROR_LABEL[playerError!] ?? 'This video cannot be played right now.'}
                </p>
                {currentIndex < playable.length - 1 && (
                  <button
                    onClick={() => goTo(1)}
                    className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-white/15 hover:bg-white/25"
                  >
                    Skip to next video
                  </button>
                )}
              </div>
            )}
            {!playlist && <div className="absolute inset-0 animate-pulse bg-(--color-border)" />}
          </div>

          {current && (
            <div className="flex flex-col sm:flex-row sm:items-start gap-3">
              <div className="flex-1 min-w-0">
                <h1 className="text-lg font-semibold text-(--color-text-primary) leading-snug">{current.title}</h1>
                <p className="text-xs text-(--color-text-secondary) mt-1">
                  {!isSingleVideo && `Video ${current.position + 1} of ${videos.length} · `}
                  {formatClock(current.durationSeconds)}
                  {isSingleVideo && playlist && ` · ${playlist.channelTitle} · ${subjectLabel(playlist.subject)}`}
                  {saveFailed && <span className="text-amber-500"> · progress not saved, retrying…</span>}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {!isSingleVideo && (
                  <button
                    onClick={() => goTo(-1)}
                    disabled={currentIndex <= 0}
                    aria-label="Previous video"
                    className="p-2 rounded-xl border border-(--color-border) text-(--color-text-secondary) hover:text-(--color-text-primary) disabled:opacity-40"
                  >
                    <IconPlayerSkipBack size={16} />
                  </button>
                )}
                <button
                  ref={completeBtnRef}
                  key={isCompleted ? 'done' : 'todo'}
                  onClick={() => {
                    if (isCompleted) return save(current.id, { completed: false })
                    const watched = current.progress?.watchedSeconds ?? 0
                    // Ticking off a barely-watched video gets challenged first
                    if (current.durationSeconds > 120 && watched < current.durationSeconds * HONEST_WATCH_RATIO) {
                      confirmSkimmedComplete({
                        watchedSeconds: watched,
                        durationSeconds: current.durationSeconds,
                        onConfirm: () => save(current.id, { completed: true }),
                      })
                      return
                    }
                    save(current.id, { completed: true })
                  }}
                  className={[
                    'flex items-center gap-1.5 text-xs font-semibold px-3 py-2 rounded-xl border transition-colors',
                    isCompleted ? 'pa-pop shadow-[0_0_18px_-4px_rgba(52,211,153,0.6)]' : '',
                    isCompleted
                      ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-500'
                      : 'border-(--color-border) text-(--color-text-primary) hover:border-emerald-500/40 hover:text-emerald-500',
                  ].join(' ')}
                >
                  {isCompleted ? <IconCircleCheckFilled size={16} /> : <IconCircleCheck size={16} />}
                  {isCompleted ? 'Completed' : 'Mark complete'}
                </button>
                {!isSingleVideo && (
                  <button
                    onClick={() => goTo(1)}
                    disabled={currentIndex < 0 || currentIndex >= playable.length - 1}
                    aria-label="Next video"
                    className="p-2 rounded-xl border border-(--color-border) text-(--color-text-secondary) hover:text-(--color-text-primary) disabled:opacity-40"
                  >
                    <IconPlayerSkipForward size={16} />
                  </button>
                )}
              </div>
            </div>
          )}
          {current && playlist && (
            <VideoNotesPanel
              key={current.id}
              ctx={{
                source: 'youtube',
                videoKey: current.id,
                containerId: playlistId,
                containerTitle: playlist.title,
                videoTitle: current.title,
              }}
              getCurrentTime={getCurrentTime}
              onTimestamp={(t) => {
                seekTo(t)
                containerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
              }}
            />
          )}
        </section>

        {/* Playlist */}
        {!isSingleVideo && (
        <aside className="bg-(--color-surface) border border-(--color-border) rounded-2xl flex flex-col lg:max-h-[calc(100vh-9rem)] min-h-0 min-w-0">
          <div className="p-4 border-b border-(--color-border) space-y-2">
            {playlist ? (
              <>
                <h2 className="text-sm font-semibold text-(--color-text-primary) line-clamp-2">{playlist.title}</h2>
                <p className="text-xs text-(--color-text-secondary)">
                  {playlist.channelTitle} · {subjectLabel(playlist.subject)}
                </p>
                <ProgressBar value={completedCount} total={playable.length} />
                <p className="text-xs text-(--color-text-secondary)">
                  {completedCount}/{playable.length} completed
                  {watchedSeconds > 0 && ` · ${formatHours(watchedSeconds)} watched`}
                </p>
              </>
            ) : (
              <div className="h-12 animate-pulse rounded-lg bg-(--color-border) opacity-40" />
            )}
          </div>
          <div className="flex-1 overflow-y-auto p-2 space-y-0.5 max-h-[60vh] lg:max-h-none">
            {videos.map((v) => (
              <VideoRow key={v.id} video={v} active={v.id === currentId} onSelect={() => setCurrentId(v.id)} />
            ))}
          </div>
        </aside>
        )}
      </div>
    </div>
  )
}
