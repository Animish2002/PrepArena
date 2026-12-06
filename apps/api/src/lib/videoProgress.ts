// Pure rules for folding a player heartbeat into a user's stored video progress.

/** A video counts as completed once the furthest point reached passes this share of its length. */
export const COMPLETION_RATIO = 0.9
/** The client reports every ~15s; anything above this per report is ignored as bogus. */
export const MAX_WATCH_DELTA_SECONDS = 60

export interface ProgressState {
  positionSeconds: number
  maxPositionSeconds: number
  watchedSeconds: number
  completed: boolean
  completedAt: number | null
}

export interface ProgressUpdate {
  /** Current playback position */
  positionSeconds?: number
  /** Seconds of real playback since the previous report */
  watchedSeconds?: number
  /** Explicit manual mark / unmark — overrides the automatic rule */
  completed?: boolean
}

const clamp = (n: number, min: number, max: number) => Math.min(Math.max(n, min), max)

export function applyProgressUpdate(
  prev: ProgressState | null,
  update: ProgressUpdate,
  durationSeconds: number,
  now: number,
): ProgressState {
  const upperBound = durationSeconds > 0 ? durationSeconds : Number.MAX_SAFE_INTEGER
  const positionSeconds = Math.round(clamp(update.positionSeconds ?? prev?.positionSeconds ?? 0, 0, upperBound))
  // Unmarking resets the high-water mark, otherwise the next heartbeat would re-complete it
  const maxPositionSeconds =
    update.completed === false ? positionSeconds : Math.max(prev?.maxPositionSeconds ?? 0, positionSeconds)
  const watchedSeconds =
    (prev?.watchedSeconds ?? 0) + Math.round(clamp(update.watchedSeconds ?? 0, 0, MAX_WATCH_DELTA_SECONDS))

  const reachedEnd = durationSeconds > 0 && maxPositionSeconds >= durationSeconds * COMPLETION_RATIO
  const completed = update.completed ?? (prev?.completed || reachedEnd)
  const completedAt = completed ? (prev?.completed ? prev.completedAt : now) : null

  return { positionSeconds, maxPositionSeconds, watchedSeconds, completed, completedAt }
}
