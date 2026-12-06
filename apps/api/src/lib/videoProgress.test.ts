import { describe, expect, it } from 'vitest'
import { applyProgressUpdate, MAX_WATCH_DELTA_SECONDS, type ProgressState } from './videoProgress'

const DURATION = 1000
const NOW = 1_700_000_000_000

const state = (overrides: Partial<ProgressState> = {}): ProgressState => ({
  positionSeconds: 0,
  maxPositionSeconds: 0,
  watchedSeconds: 0,
  completed: false,
  completedAt: null,
  ...overrides,
})

describe('applyProgressUpdate', () => {
  it('starts a new record from the first heartbeat', () => {
    expect(applyProgressUpdate(null, { positionSeconds: 15.4, watchedSeconds: 15 }, DURATION, NOW)).toEqual(
      state({ positionSeconds: 15, maxPositionSeconds: 15, watchedSeconds: 15 }),
    )
  })

  it('accumulates watched time and keeps the furthest position reached', () => {
    const prev = state({ positionSeconds: 600, maxPositionSeconds: 600, watchedSeconds: 600 })
    const next = applyProgressUpdate(prev, { positionSeconds: 100, watchedSeconds: 15 }, DURATION, NOW)
    expect(next).toMatchObject({ positionSeconds: 100, maxPositionSeconds: 600, watchedSeconds: 615 })
  })

  it('caps a single report so a bogus delta cannot inflate learning time', () => {
    const next = applyProgressUpdate(null, { watchedSeconds: 10_000 }, DURATION, NOW)
    expect(next.watchedSeconds).toBe(MAX_WATCH_DELTA_SECONDS)
  })

  it('clamps the position to the video length', () => {
    expect(applyProgressUpdate(null, { positionSeconds: 5000 }, DURATION, NOW).positionSeconds).toBe(DURATION)
  })

  it('auto-completes at 90% and records when', () => {
    const next = applyProgressUpdate(null, { positionSeconds: 900 }, DURATION, NOW)
    expect(next).toMatchObject({ completed: true, completedAt: NOW })
  })

  it('does not auto-complete just short of the threshold', () => {
    expect(applyProgressUpdate(null, { positionSeconds: 899 }, DURATION, NOW).completed).toBe(false)
  })

  it('stays completed when rewatching, keeping the original completion time', () => {
    const prev = state({ maxPositionSeconds: 950, completed: true, completedAt: 1 })
    const next = applyProgressUpdate(prev, { positionSeconds: 10, watchedSeconds: 10 }, DURATION, NOW)
    expect(next).toMatchObject({ completed: true, completedAt: 1, positionSeconds: 10 })
  })

  it('supports marking complete manually without watching', () => {
    expect(applyProgressUpdate(null, { completed: true }, DURATION, NOW)).toMatchObject({ completed: true, completedAt: NOW })
  })

  it('unmarking stays unmarked on the next heartbeat', () => {
    const done = state({ positionSeconds: 950, maxPositionSeconds: 950, completed: true, completedAt: 1 })
    const unmarked = applyProgressUpdate(done, { completed: false, positionSeconds: 0 }, DURATION, NOW)
    expect(unmarked).toMatchObject({ completed: false, completedAt: null, maxPositionSeconds: 0 })

    const next = applyProgressUpdate(unmarked, { positionSeconds: 15, watchedSeconds: 15 }, DURATION, NOW)
    expect(next.completed).toBe(false)
  })

  it('never auto-completes a video with unknown duration', () => {
    expect(applyProgressUpdate(null, { positionSeconds: 500 }, 0, NOW).completed).toBe(false)
  })
})
