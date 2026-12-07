import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'

// Official YouTube IFrame Player API, loaded once per page.

declare global {
  interface Window {
    YT?: typeof YT
    onYouTubeIframeAPIReady?: () => void
  }
}

const HEARTBEAT_MS = 15_000

let iframeApi: Promise<typeof YT> | null = null

function loadIframeApi(): Promise<typeof YT> {
  if (window.YT?.Player) return Promise.resolve(window.YT)
  iframeApi ??= new Promise((resolve, reject) => {
    const previous = window.onYouTubeIframeAPIReady
    window.onYouTubeIframeAPIReady = () => {
      previous?.()
      resolve(window.YT!)
    }
    const script = document.createElement('script')
    script.src = 'https://www.youtube.com/iframe_api'
    script.onerror = () => {
      iframeApi = null
      reject(new Error('Could not load the YouTube player'))
    }
    document.head.appendChild(script)
  })
  return iframeApi
}

export interface ProgressReport {
  videoId: string
  positionSeconds: number
  /** Real playback seconds since the previous report for this video */
  watchedSeconds: number
}

interface PlayerCallbacks {
  onReport: (report: ProgressReport) => void
  onEnded: (videoId: string) => void
  /** YouTube error codes: 2 bad id, 5 HTML5 error, 100 removed/private, 101/150 embedding disabled */
  onError: (videoId: string, code: number) => void
  /** Fires when playback starts, or stops for any reason (pause, buffering, end) */
  onPlayingChange?: (playing: boolean) => void
}

interface Options extends PlayerCallbacks {
  videoId: string | null
  /** Read when a video is loaded; changing it alone does not seek */
  startSeconds: number
}

/**
 * Mounts a YouTube player inside `containerRef` and reports progress on a
 * heartbeat, on pause / buffer / end, when switching videos, when the tab is
 * hidden and on unmount. Watched time counts only while actually playing.
 */
export function useYouTubePlayer(containerRef: RefObject<HTMLDivElement | null>, options: Options) {
  const { videoId, startSeconds } = options
  const [loadError, setLoadError] = useState<string | null>(null)

  const callbacks = useRef<PlayerCallbacks>(options)
  callbacks.current = options
  const startRef = useRef(startSeconds)
  startRef.current = startSeconds

  const playerRef = useRef<YT.Player | null>(null)
  const currentVideo = useRef<string | null>(null)
  const playingSince = useRef<number | null>(null)
  const lastReported = useRef({ videoId: '', position: -1 })

  // Sends whatever has accumulated for the current video since the last report
  const flush = useRef(() => {
    const player = playerRef.current
    const id = currentVideo.current
    if (!player || !id || typeof player.getCurrentTime !== 'function') return

    const now = performance.now()
    let watched = 0
    if (playingSince.current != null) {
      watched = (now - playingSince.current) / 1000
      playingSince.current = now
    }
    const position = player.getCurrentTime() || 0

    const last = lastReported.current
    const moved = last.videoId !== id || Math.abs(last.position - position) >= 1
    if (watched < 1 && !moved) return

    lastReported.current = { videoId: id, position }
    callbacks.current.onReport({ videoId: id, positionSeconds: position, watchedSeconds: watched })
  }).current

  // Create the player on first video, switch videos afterwards
  useEffect(() => {
    if (!videoId) return

    if (playerRef.current) {
      if (currentVideo.current === videoId) return
      flush()
      currentVideo.current = videoId
      playingSince.current = null
      playerRef.current.loadVideoById({ videoId, startSeconds: startRef.current })
      return
    }

    currentVideo.current = videoId
    let cancelled = false

    loadIframeApi()
      .then((yt) => {
        const container = containerRef.current
        if (cancelled || !container || playerRef.current) return

        // YT replaces its target node with an iframe, so give it a node React doesn't own
        const target = document.createElement('div')
        container.replaceChildren(target)

        playerRef.current = new yt.Player(target, {
          host: 'https://www.youtube-nocookie.com',
          videoId: currentVideo.current!,
          width: '100%',
          height: '100%',
          playerVars: {
            start: Math.floor(startRef.current),
            rel: 0,
            playsinline: 1,
            origin: window.location.origin,
          },
          events: {
            onStateChange: ({ data }) => {
              const id = currentVideo.current
              if (data === yt.PlayerState.PLAYING) {
                playingSince.current ??= performance.now()
                callbacks.current.onPlayingChange?.(true)
                return
              }
              if (data === yt.PlayerState.PAUSED || data === yt.PlayerState.BUFFERING || data === yt.PlayerState.ENDED) {
                flush()
                playingSince.current = null
                callbacks.current.onPlayingChange?.(false)
              }
              if (data === yt.PlayerState.ENDED && id) callbacks.current.onEnded(id)
            },
            onError: ({ data }) => {
              playingSince.current = null
              if (currentVideo.current) callbacks.current.onError(currentVideo.current, data)
            },
          },
        })
      })
      .catch((err: Error) => setLoadError(err.message))

    return () => {
      cancelled = true
    }
  }, [videoId, containerRef, flush])

  // Heartbeat while playing, plus saves when the tab goes to the background
  useEffect(() => {
    const interval = window.setInterval(() => {
      if (playingSince.current != null) flush()
    }, HEARTBEAT_MS)
    const onHide = () => {
      if (document.visibilityState === 'hidden') flush()
    }
    document.addEventListener('visibilitychange', onHide)
    window.addEventListener('pagehide', flush)

    return () => {
      window.clearInterval(interval)
      document.removeEventListener('visibilitychange', onHide)
      window.removeEventListener('pagehide', flush)
      flush()
      playerRef.current?.destroy()
      playerRef.current = null
    }
  }, [flush])

  // For notes: read the playhead and jump to a timestamp
  const getCurrentTime = useCallback(() => playerRef.current?.getCurrentTime?.() ?? 0, [])
  const seekTo = useCallback((seconds: number) => {
    const p = playerRef.current
    if (!p) return
    p.seekTo(seconds, true)
    p.playVideo?.()
  }, [])

  return { loadError, getCurrentTime, seekTo }
}
