import { useCallback, useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import {
  IconPlayerPlayFilled,
  IconPlayerPauseFilled,
  IconRewindBackward10,
  IconRewindForward10,
  IconVolume,
  IconVolume2,
  IconVolumeOff,
  IconMaximize,
  IconMinimize,
  IconPictureInPicture,
  IconSettings,
  IconPlayerSkipForwardFilled,
  IconRefresh,
  IconCheck,
} from '@tabler/icons-react'
import { formatTime } from '../../lib/library'

const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2]
const PREFS_KEY = 'preparena_player_prefs'

interface Prefs {
  volume: number
  muted: boolean
  rate: number
}

function loadPrefs(): Prefs {
  try {
    return { volume: 1, muted: false, rate: 1, ...JSON.parse(localStorage.getItem(PREFS_KEY) ?? '{}') }
  } catch {
    return { volume: 1, muted: false, rate: 1 }
  }
}

interface VideoPlayerProps {
  src: string
  title: string
  startAt?: number
  /** called every few seconds, on pause and on unmount */
  onProgress?: (position: number, duration: number, completed: boolean) => void
  /** asked when the signed URL has likely expired; resolves to a fresh one */
  onRefreshSource?: () => Promise<string | null>
  next?: { title: string; onGo: () => void } | null
  onPlayingChange?: (playing: boolean) => void
  /** localStorage key for real watch time; enables the honesty checks below */
  watchKey?: string
  /** reached the end without actually watching most of it */
  onSkimmedEnd?: () => void
  /** jumped far ahead (seconds skipped) */
  onSkipAhead?: (seconds: number) => void
}

/** Share of a video that must really be played before reaching the end counts as done. */
const HONEST_RATIO = 0.5
const BIG_JUMP_SECONDS = 120

type DocWithWebkit = Document & { webkitFullscreenElement?: Element }
type VideoWithWebkit = HTMLVideoElement & { webkitEnterFullscreen?: () => void }

export default function VideoPlayer({
  src,
  title,
  startAt = 0,
  onProgress,
  onRefreshSource,
  next,
  onPlayingChange,
  watchKey,
  onSkimmedEnd,
  onSkipAhead,
}: VideoPlayerProps) {
  const wrapRef = useRef<HTMLDivElement>(null)
  const videoRef = useRef<HTMLVideoElement>(null)
  const barRef = useRef<HTMLDivElement>(null)
  const hideTimer = useRef<number | undefined>(undefined)
  const lastSaved = useRef(0)
  const completedRef = useRef(false)
  const tapRef = useRef<{ t: number; x: number } | null>(null)
  const onProgressRef = useRef(onProgress)
  onProgressRef.current = onProgress

  // ── honest watch time ─────────────────────────────────────────────────────
  // Only real playback adds up (seeking doesn't); persisted per video.
  const watchedRef = useRef(Number(watchKey ? localStorage.getItem(watchKey) : 0) || 0)
  const lastTimeRef = useRef<number | null>(null)
  const skimWarnedRef = useRef(false)
  const lastSkipWarnRef = useRef(0)
  const seekFromRef = useRef<number | null>(null)
  const persistWatched = useCallback(() => {
    if (watchKey) localStorage.setItem(watchKey, String(Math.round(watchedRef.current)))
  }, [watchKey])
  const isHonest = (duration: number) => duration < 120 || watchedRef.current >= duration * HONEST_RATIO

  const [source, setSource] = useState(src)
  const [playing, setPlaying] = useState(false)
  const [current, setCurrent] = useState(0)
  const [duration, setDuration] = useState(0)
  const [buffered, setBuffered] = useState(0)
  const [waiting, setWaiting] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [prefs, setPrefs] = useState<Prefs>(loadPrefs)
  const [showControls, setShowControls] = useState(true)
  const [menuOpen, setMenuOpen] = useState(false)
  const [fullscreen, setFullscreen] = useState(false)
  const [hover, setHover] = useState<{ x: number; t: number } | null>(null)
  const [scrubbing, setScrubbing] = useState(false)
  const [flash, setFlash] = useState<{ key: number; text: string; side?: 'left' | 'right' } | null>(null)
  const [resumed, setResumed] = useState(false)
  const [ended, setEnded] = useState(false)
  const [countdown, setCountdown] = useState<number | null>(null)

  useEffect(() => setSource(src), [src])

  // persist volume / speed preferences
  useEffect(() => {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs))
    const v = videoRef.current
    if (!v) return
    v.volume = prefs.volume
    v.muted = prefs.muted
    v.playbackRate = prefs.rate
  }, [prefs])

  const report = useCallback((force = false) => {
    const v = videoRef.current
    if (!v || !Number.isFinite(v.duration) || v.duration === 0) return
    const reachedEnd = v.currentTime / v.duration >= 0.9
    if (reachedEnd && !completedRef.current) {
      if (isHonest(v.duration)) completedRef.current = true
      else if (!skimWarnedRef.current) {
        skimWarnedRef.current = true
        onSkimmedEnd?.()
      }
    }
    persistWatched()
    const now = Date.now()
    if (force || now - lastSaved.current > 10_000) {
      lastSaved.current = now
      onProgressRef.current?.(v.currentTime, v.duration, completedRef.current)
    }
  }, [])

  // save on unmount (navigating to another lecture)
  useEffect(() => () => report(true), [report])

  // ── controls visibility ─────────────────────────────────────────────────────
  const poke = useCallback(() => {
    setShowControls(true)
    window.clearTimeout(hideTimer.current)
    hideTimer.current = window.setTimeout(() => {
      if (videoRef.current && !videoRef.current.paused) {
        setShowControls(false)
        setMenuOpen(false)
      }
    }, 2600)
  }, [])

  useEffect(() => () => window.clearTimeout(hideTimer.current), [])

  const showFlash = (text: string, side?: 'left' | 'right') => setFlash({ key: Date.now(), text, side })

  // ── actions ─────────────────────────────────────────────────────────────────
  const togglePlay = useCallback(() => {
    const v = videoRef.current
    if (!v) return
    if (v.paused || v.ended) {
      setEnded(false)
      setCountdown(null)
      v.play().catch(() => {})
    } else v.pause()
  }, [])

  const seekBy = useCallback((delta: number) => {
    const v = videoRef.current
    if (!v || !Number.isFinite(v.duration)) return
    v.currentTime = Math.min(Math.max(0, v.currentTime + delta), v.duration)
    setCurrent(v.currentTime)
  }, [])

  const seekTo = useCallback((t: number) => {
    const v = videoRef.current
    if (!v || !Number.isFinite(v.duration)) return
    v.currentTime = Math.min(Math.max(0, t), v.duration)
    setCurrent(v.currentTime)
  }, [])

  const setRate = (rate: number) => {
    setPrefs((p) => ({ ...p, rate }))
    showFlash(`${rate}×`)
  }

  const toggleMute = useCallback(() => setPrefs((p) => ({ ...p, muted: !p.muted || p.volume === 0, volume: p.volume || 0.6 })), [])

  const toggleFullscreen = useCallback(() => {
    const doc = document as DocWithWebkit
    const el = wrapRef.current
    const v = videoRef.current as VideoWithWebkit | null
    if (!el) return
    if (document.fullscreenElement || doc.webkitFullscreenElement) {
      document.exitFullscreen?.().catch(() => {})
    } else if (el.requestFullscreen) {
      el.requestFullscreen()
        .then(() => (screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> })?.lock?.('landscape'))
        .catch(() => {})
    } else {
      // iOS Safari: only the <video> itself can go fullscreen
      v?.webkitEnterFullscreen?.()
    }
  }, [])

  const togglePip = async () => {
    const v = videoRef.current
    if (!v) return
    try {
      if (document.pictureInPictureElement) await document.exitPictureInPicture()
      else await v.requestPictureInPicture()
    } catch {
      // unsupported
    }
  }

  useEffect(() => {
    const onFs = () => setFullscreen(!!(document.fullscreenElement || (document as DocWithWebkit).webkitFullscreenElement))
    document.addEventListener('fullscreenchange', onFs)
    document.addEventListener('webkitfullscreenchange', onFs)
    return () => {
      document.removeEventListener('fullscreenchange', onFs)
      document.removeEventListener('webkitfullscreenchange', onFs)
    }
  }, [])

  // ── keyboard shortcuts (YouTube-style) ──────────────────────────────────────
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement
      if (t.closest('input, textarea, select, [contenteditable="true"]') || e.metaKey || e.ctrlKey || e.altKey) return
      const v = videoRef.current
      if (!v) return
      let handled = true
      switch (e.key) {
        case ' ':
        case 'k':
          togglePlay()
          break
        case 'ArrowLeft':
          seekBy(-5)
          showFlash('−5s', 'left')
          break
        case 'ArrowRight':
          seekBy(5)
          showFlash('+5s', 'right')
          break
        case 'j':
          seekBy(-10)
          showFlash('−10s', 'left')
          break
        case 'l':
          seekBy(10)
          showFlash('+10s', 'right')
          break
        case 'ArrowUp':
          setPrefs((p) => ({ ...p, muted: false, volume: Math.min(1, +(p.volume + 0.1).toFixed(2)) }))
          break
        case 'ArrowDown':
          setPrefs((p) => ({ ...p, volume: Math.max(0, +(p.volume - 0.1).toFixed(2)) }))
          break
        case 'm':
          toggleMute()
          break
        case 'f':
          toggleFullscreen()
          break
        case '>':
          setRate(SPEEDS[Math.min(SPEEDS.length - 1, SPEEDS.indexOf(prefs.rate) + 1)] ?? 1)
          break
        case '<':
          setRate(SPEEDS[Math.max(0, SPEEDS.indexOf(prefs.rate) - 1)] ?? 1)
          break
        default:
          if (/^[0-9]$/.test(e.key) && Number.isFinite(v.duration)) seekTo((Number(e.key) / 10) * v.duration)
          else handled = false
      }
      if (handled) {
        e.preventDefault()
        poke()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [togglePlay, seekBy, seekTo, toggleMute, toggleFullscreen, poke, prefs.rate]) // eslint-disable-line react-hooks/exhaustive-deps

  // ── "up next" countdown ─────────────────────────────────────────────────────
  useEffect(() => {
    if (countdown === null) return
    if (countdown <= 0) {
      next?.onGo()
      return
    }
    const id = window.setTimeout(() => setCountdown((c) => (c === null ? null : c - 1)), 1000)
    return () => window.clearTimeout(id)
  }, [countdown, next])

  // ── video events ────────────────────────────────────────────────────────────
  const onLoadedMetadata = () => {
    const v = videoRef.current
    if (!v) return
    setDuration(v.duration)
    v.volume = prefs.volume
    v.muted = prefs.muted
    v.playbackRate = prefs.rate
    // resume where the user left off, unless they had basically finished
    if (startAt > 5 && startAt < v.duration - 10 && current === 0) {
      v.currentTime = startAt
      setResumed(true)
      window.setTimeout(() => setResumed(false), 5000)
    } else if (current > 0) {
      // reloaded after a source refresh
      v.currentTime = current
    }
  }

  const onTimeUpdate = () => {
    const v = videoRef.current
    if (!v) return
    if (!scrubbing) setCurrent(v.currentTime)
    if (!v.paused && !v.seeking) {
      const last = lastTimeRef.current
      const d = last === null ? 0 : v.currentTime - last
      // normal playback (even at 2×) moves well under 2s between timeupdates
      if (d > 0 && d < 2) watchedRef.current += d
    }
    lastTimeRef.current = v.currentTime
    if (v.buffered.length) {
      // the buffered range that contains the playhead
      for (let i = 0; i < v.buffered.length; i++) {
        if (v.buffered.start(i) <= v.currentTime && v.currentTime <= v.buffered.end(i)) {
          setBuffered(v.buffered.end(i))
          break
        }
      }
    }
    report()
  }

  const onError = async () => {
    // most likely the signed URL expired after a long pause
    if (onRefreshSource) {
      const fresh = await onRefreshSource()
      if (fresh && fresh !== source) {
        setSource(fresh)
        setError(null)
        return
      }
    }
    setError('This video could not be loaded.')
    setWaiting(false)
  }

  // ── seek bar (pointer events work for mouse and touch) ──────────────────────
  const timeAt = (clientX: number) => {
    const bar = barRef.current
    if (!bar || !duration) return 0
    const r = bar.getBoundingClientRect()
    return (Math.min(Math.max(0, clientX - r.left), r.width) / r.width) * duration
  }

  const onBarDown = (e: React.PointerEvent) => {
    e.currentTarget.setPointerCapture(e.pointerId)
    setScrubbing(true)
    setCurrent(timeAt(e.clientX))
  }
  const onBarMove = (e: React.PointerEvent) => {
    const bar = barRef.current
    if (!bar) return
    const r = bar.getBoundingClientRect()
    setHover({ x: Math.min(Math.max(0, e.clientX - r.left), r.width), t: timeAt(e.clientX) })
    if (scrubbing) setCurrent(timeAt(e.clientX))
  }
  const onBarUp = (e: React.PointerEvent) => {
    if (!scrubbing) return
    setScrubbing(false)
    seekTo(timeAt(e.clientX))
  }

  // ── taps: single = toggle UI/play, double on the sides = ±10s ───────────────
  const onSurfaceClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (menuOpen) {
      setMenuOpen(false)
      return
    }
    const r = e.currentTarget.getBoundingClientRect()
    const x = (e.clientX - r.left) / r.width
    const now = Date.now()
    const prev = tapRef.current
    tapRef.current = { t: now, x }
    if (prev && now - prev.t < 300) {
      tapRef.current = null
      if (x < 0.35) {
        seekBy(-10)
        showFlash('−10s', 'left')
      } else if (x > 0.65) {
        seekBy(10)
        showFlash('+10s', 'right')
      } else toggleFullscreen()
      return
    }
    window.setTimeout(() => {
      if (tapRef.current?.t !== now) return
      tapRef.current = null
      const coarse = window.matchMedia('(pointer: coarse)').matches
      // on touch, the first tap only reveals the controls
      if (coarse && !showControls) poke()
      else togglePlay()
    }, 260)
  }

  const pct = duration ? (current / duration) * 100 : 0
  const bufPct = duration ? (buffered / duration) * 100 : 0
  const VolumeIcon = prefs.muted || prefs.volume === 0 ? IconVolumeOff : prefs.volume < 0.5 ? IconVolume2 : IconVolume
  const controlsVisible = showControls || !playing || menuOpen || scrubbing

  return (
    <div
      ref={wrapRef}
      className={`group/player relative w-full bg-black overflow-hidden select-none ${
        fullscreen ? 'h-full' : 'aspect-video rounded-2xl'
      } ${controlsVisible ? '' : 'cursor-none'}`}
      onPointerMove={poke}
      onPointerLeave={() => playing && setShowControls(false)}
    >
      <video
        ref={videoRef}
        src={source}
        className="absolute inset-0 w-full h-full object-contain"
        playsInline
        preload="metadata"
        aria-label={title}
        onLoadedMetadata={onLoadedMetadata}
        onTimeUpdate={onTimeUpdate}
        onPlay={() => {
          setPlaying(true)
          onPlayingChange?.(true)
          poke()
        }}
        onPause={() => {
          setPlaying(false)
          onPlayingChange?.(false)
          setShowControls(true)
          report(true)
        }}
        onWaiting={() => setWaiting(true)}
        onCanPlay={() => setWaiting(false)}
        onPlaying={() => setWaiting(false)}
        onSeeking={() => {
          const v = videoRef.current
          if (!v) return
          if (seekFromRef.current === null) seekFromRef.current = lastTimeRef.current ?? v.currentTime
        }}
        onSeeked={() => {
          const v = videoRef.current
          const from = seekFromRef.current
          seekFromRef.current = null
          lastTimeRef.current = v?.currentTime ?? null
          if (!v || from === null) return
          const jump = v.currentTime - from
          const now = Date.now()
          if (jump > BIG_JUMP_SECONDS && now - lastSkipWarnRef.current > 180_000 && v.currentTime / v.duration < 0.9) {
            lastSkipWarnRef.current = now
            onSkipAhead?.(jump)
          }
        }}
        onEnded={() => {
          const v = videoRef.current
          if (v && isHonest(v.duration)) completedRef.current = true
          else if (!skimWarnedRef.current) {
            skimWarnedRef.current = true
            onSkimmedEnd?.()
          }
          report(true)
          setEnded(true)
          if (next && completedRef.current) setCountdown(6)
        }}
        onError={onError}
        onDurationChange={() => videoRef.current && setDuration(videoRef.current.duration)}
      />

      {/* click / tap surface */}
      <div className="absolute inset-0" onClick={onSurfaceClick} />

      {/* spinner */}
      {waiting && !error && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div className="w-12 h-12 rounded-full border-[3px] border-white/25 border-t-white animate-spin" />
        </div>
      )}

      {/* big play button when paused */}
      <AnimatePresence>
        {!playing && !waiting && !error && !ended && (
          <motion.button
            initial={{ opacity: 0, scale: 0.8 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 1.2 }}
            transition={{ duration: 0.15 }}
            onClick={togglePlay}
            aria-label="Play"
            className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-16 h-16 sm:w-20 sm:h-20 rounded-full bg-(--color-accent)/90 hover:bg-(--color-accent) text-white flex items-center justify-center shadow-2xl backdrop-blur"
          >
            <IconPlayerPlayFilled size={30} className="ml-1" />
          </motion.button>
        )}
      </AnimatePresence>

      {/* seek / speed flash */}
      <AnimatePresence>
        {flash && (
          <motion.div
            key={flash.key}
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            onAnimationComplete={() => window.setTimeout(() => setFlash((f) => (f?.key === flash.key ? null : f)), 450)}
            className={`pointer-events-none absolute top-1/2 -translate-y-1/2 px-4 py-2 rounded-full bg-black/60 text-white text-sm font-semibold backdrop-blur ${
              flash.side === 'left' ? 'left-[12%]' : flash.side === 'right' ? 'right-[12%]' : 'left-1/2 -translate-x-1/2'
            }`}
          >
            {flash.text}
          </motion.div>
        )}
      </AnimatePresence>

      {/* resumed toast */}
      <AnimatePresence>
        {resumed && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            className="absolute top-3 left-3 flex items-center gap-2 pl-3 pr-1.5 py-1.5 rounded-full bg-black/70 text-white text-xs backdrop-blur"
          >
            Resumed from {formatTime(startAt)}
            <button
              onClick={() => {
                seekTo(0)
                setResumed(false)
              }}
              className="px-2 py-0.5 rounded-full bg-white/15 hover:bg-white/25 font-semibold"
            >
              Start over
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ended / up next */}
      {ended && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/70 backdrop-blur-sm text-white p-4 text-center">
          <div className="flex items-center gap-2 text-emerald-400 text-sm font-semibold">
            {completedRef.current ? (
              <>
                <IconCheck size={18} /> Lecture complete
              </>
            ) : (
              <span className="text-amber-400">Reached the end, but most of it was skipped</span>
            )}
          </div>
          {next ? (
            <>
              <p className="text-xs text-white/60 uppercase tracking-wider">Up next</p>
              <p className="text-base sm:text-lg font-semibold max-w-md line-clamp-2">{next.title}</p>
              <div className="flex gap-2 mt-1">
                <button
                  onClick={() => setCountdown(null)}
                  className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-sm font-medium"
                >
                  Cancel
                </button>
                <button
                  onClick={next.onGo}
                  className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-(--color-accent) hover:opacity-90 text-sm font-semibold"
                >
                  <IconPlayerSkipForwardFilled size={14} />
                  Play now{countdown !== null ? ` (${countdown})` : ''}
                </button>
              </div>
            </>
          ) : (
            <button
              onClick={togglePlay}
              className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-sm font-medium"
            >
              <IconRefresh size={14} /> Watch again
            </button>
          )}
        </div>
      )}

      {/* error */}
      {error && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/80 text-white text-sm p-4 text-center">
          <p>{error}</p>
          <button
            onClick={async () => {
              setError(null)
              setWaiting(true)
              const fresh = (await onRefreshSource?.()) ?? source
              setSource(fresh === source ? `${fresh}&r=${Date.now()}` : fresh)
            }}
            className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 font-medium"
          >
            <IconRefresh size={14} /> Retry
          </button>
        </div>
      )}

      {/* control bar */}
      <div
        className={`absolute inset-x-0 bottom-0 pt-16 bg-linear-to-t from-black/85 via-black/40 to-transparent transition-opacity duration-200 ${
          controlsVisible && !ended && !error ? 'opacity-100' : 'opacity-0 pointer-events-none'
        }`}
      >
        {/* seek bar */}
        <div
          ref={barRef}
          className="relative mx-3 sm:mx-4 h-5 flex items-center cursor-pointer touch-none group/bar"
          onPointerDown={onBarDown}
          onPointerMove={onBarMove}
          onPointerUp={onBarUp}
          onPointerLeave={() => setHover(null)}
          role="slider"
          aria-label="Seek"
          aria-valuemin={0}
          aria-valuemax={Math.round(duration)}
          aria-valuenow={Math.round(current)}
        >
          <div className="relative w-full h-1 group-hover/bar:h-1.5 transition-all rounded-full bg-white/20">
            <div className="absolute inset-y-0 left-0 rounded-full bg-white/35" style={{ width: `${bufPct}%` }} />
            <div className="absolute inset-y-0 left-0 rounded-full bg-(--color-accent)" style={{ width: `${pct}%` }} />
            <div
              className={`absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3.5 h-3.5 rounded-full bg-white shadow transition-transform ${
                scrubbing ? 'scale-125' : 'scale-0 group-hover/bar:scale-100 group-hover/player:scale-100'
              }`}
              style={{ left: `${pct}%` }}
            />
          </div>
          {hover && duration > 0 && (
            <div
              className="pointer-events-none absolute -top-7 -translate-x-1/2 px-1.5 py-0.5 rounded bg-black/80 text-white text-[11px] font-medium tabular-nums hidden sm:block"
              style={{ left: hover.x }}
            >
              {formatTime(hover.t)}
            </div>
          )}
        </div>

        <div className="flex items-center gap-0.5 sm:gap-1 px-2 sm:px-3 pb-2 sm:pb-3 text-white">
          <CtrlButton label={playing ? 'Pause (k)' : 'Play (k)'} onClick={togglePlay}>
            {playing ? <IconPlayerPauseFilled size={20} /> : <IconPlayerPlayFilled size={20} />}
          </CtrlButton>
          <CtrlButton label="Back 10s (j)" onClick={() => seekBy(-10)}>
            <IconRewindBackward10 size={20} />
          </CtrlButton>
          <CtrlButton label="Forward 10s (l)" onClick={() => seekBy(10)}>
            <IconRewindForward10 size={20} />
          </CtrlButton>

          {/* volume: slider only where there's a mouse */}
          <div className="hidden sm:flex items-center group/vol">
            <CtrlButton label="Mute (m)" onClick={toggleMute}>
              <VolumeIcon size={20} />
            </CtrlButton>
            {/* collapsed to zero width until hovered; overflow-hidden hides the thumb */}
            <div className="w-0 group-hover/vol:w-20 group-focus-within/vol:w-20 overflow-hidden transition-[width] duration-200">
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={prefs.muted ? 0 : prefs.volume}
                onChange={(e) => setPrefs((p) => ({ ...p, volume: Number(e.target.value), muted: Number(e.target.value) === 0 }))}
                aria-label="Volume"
                className="w-[76px] mx-0.5 accent-white bg-transparent cursor-pointer align-middle"
              />
            </div>
          </div>

          <span className="ml-1.5 text-[11px] sm:text-xs tabular-nums text-white/90 whitespace-nowrap">
            {formatTime(current)} <span className="text-white/50">/ {formatTime(duration)}</span>
          </span>

          <div className="flex-1" />

          <div className="relative">
            <CtrlButton label="Playback speed" onClick={() => setMenuOpen((o) => !o)}>
              <span className="flex items-center gap-1">
                <IconSettings size={18} />
                {prefs.rate !== 1 && <span className="text-[11px] font-semibold">{prefs.rate}×</span>}
              </span>
            </CtrlButton>
            <AnimatePresence>
              {menuOpen && (
                <motion.div
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 6 }}
                  transition={{ duration: 0.12 }}
                  className="absolute bottom-full right-0 mb-2 w-36 py-1.5 rounded-xl bg-zinc-900/95 border border-white/10 shadow-2xl backdrop-blur max-h-64 overflow-y-auto"
                >
                  <p className="px-3 pb-1 text-[10px] uppercase tracking-wider text-white/50">Speed</p>
                  {SPEEDS.map((s) => (
                    <button
                      key={s}
                      onClick={() => {
                        setRate(s)
                        setMenuOpen(false)
                      }}
                      className={`w-full flex items-center justify-between px-3 py-1.5 text-sm hover:bg-white/10 ${
                        s === prefs.rate ? 'text-(--color-accent) font-semibold' : 'text-white'
                      }`}
                    >
                      {s === 1 ? 'Normal' : `${s}×`}
                      {s === prefs.rate && <IconCheck size={14} />}
                    </button>
                  ))}
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {typeof document !== 'undefined' && document.pictureInPictureEnabled && (
            <CtrlButton label="Picture in picture" onClick={togglePip} className="hidden sm:flex">
              <IconPictureInPicture size={19} />
            </CtrlButton>
          )}
          <CtrlButton label={fullscreen ? 'Exit full screen (f)' : 'Full screen (f)'} onClick={toggleFullscreen}>
            {fullscreen ? <IconMinimize size={19} /> : <IconMaximize size={19} />}
          </CtrlButton>
        </div>
      </div>
    </div>
  )
}

function CtrlButton({
  label,
  onClick,
  children,
  className = '',
}: {
  label: string
  onClick: () => void
  children: React.ReactNode
  className?: string
}) {
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation()
        onClick()
      }}
      title={label}
      aria-label={label}
      className={`flex items-center justify-center min-w-9 h-9 px-1.5 rounded-lg hover:bg-white/15 active:bg-white/25 transition-colors ${className}`}
    >
      {children}
    </button>
  )
}
