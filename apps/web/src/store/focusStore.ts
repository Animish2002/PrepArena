import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'
import type { RoadmapProgressResponse } from '@preParena/shared'
import {
  buildAlert,
  realityFacts,
  type Distraction,
  type DistractionKind,
  type FocusAlert,
  type RealityFacts,
} from '../lib/focus'

interface FocusSession {
  startedAt: number
  distractions: Distraction[]
}

interface FocusState {
  session: FocusSession | null
  /** Snapshot used for the reality-check numbers; refreshed when a session starts */
  progress: RoadmapProgressResponse | null
  alert: FocusAlert | null
  /** Shown after ending a session */
  summary: RealityFacts | null

  start: (progress: RoadmapProgressResponse | null) => void
  end: () => void
  recordDistraction: (kind: DistractionKind, durationMs: number) => void
  dismissAlert: () => void
  dismissSummary: () => void
}

export const useFocusStore = create<FocusState>()(
  persist(
    (set, get) => ({
      session: null,
      progress: null,
      alert: null,
      summary: null,

      start: (progress) => set({ session: { startedAt: Date.now(), distractions: [] }, progress, alert: null, summary: null }),

      end: () => {
        const { session, progress } = get()
        if (!session) return
        set({ session: null, alert: null, summary: realityFacts(progress, session, Date.now()) })
      },

      recordDistraction: (kind, durationMs) => {
        const { session, progress } = get()
        if (!session) return
        const distraction: Distraction = { kind, at: Date.now(), durationMs }
        const next = { ...session, distractions: [...session.distractions, distraction] }
        set({ session: next, alert: buildAlert(realityFacts(progress, next, distraction.at), distraction) })
      },

      dismissAlert: () => set({ alert: null }),
      dismissSummary: () => set({ summary: null }),
    }),
    {
      name: 'preParena_focus',
      storage: createJSONStorage(() => localStorage),
      // A pending reality check survives a reload — refreshing is not an escape hatch
      partialize: ({ session, progress, alert }) => ({ session, progress, alert }),
    },
  ),
)
