import { create } from 'zustand'

/** win = achievement, warn = cutting corners, fail = it did not count */
export type FeedbackTone = 'win' | 'big-win' | 'warn' | 'fail'

export interface FeedbackAction {
  label: string
  onClick: () => void
  variant?: 'primary' | 'danger' | 'ghost'
}

export interface Feedback {
  id: number
  tone: FeedbackTone
  title: string
  detail?: string
  /** short badge shown next to the title, e.g. "+1 lecture" */
  badge?: string
  actions?: FeedbackAction[]
  /** ms; 0 keeps it until dismissed */
  duration?: number
}

interface FeedbackState {
  items: Feedback[]
  push: (f: Omit<Feedback, 'id'>) => number
  dismiss: (id: number) => void
}

let nextId = 1

export const useFeedbackStore = create<FeedbackState>((set) => ({
  items: [],
  push: (f) => {
    const id = nextId++
    // Keep at most 3 on screen; newest wins
    set((s) => ({ items: [...s.items.slice(-2), { ...f, id }] }))
    return id
  },
  dismiss: (id) => set((s) => ({ items: s.items.filter((i) => i.id !== id) })),
}))

export const feedback = {
  push: (f: Omit<Feedback, 'id'>) => useFeedbackStore.getState().push(f),
  dismiss: (id: number) => useFeedbackStore.getState().dismiss(id),
}
