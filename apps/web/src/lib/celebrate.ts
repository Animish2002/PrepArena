import confetti from 'canvas-confetti'
import { feedback, type FeedbackAction } from '../store/feedbackStore'

/**
 * Small, honest feedback for learning:
 *  - real progress gets a burst of colour and a badge
 *  - cutting corners (skimming, marking unwatched videos done) gets called out
 * Motion respects prefers-reduced-motion; confetti is skipped there.
 */

const COLORS = ['#818cf8', '#6366f1', '#22d3ee', '#34d399', '#facc15']
const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

function vibrate(pattern: number | number[]) {
  try {
    navigator.vibrate?.(pattern)
  } catch {
    // unsupported
  }
}

function originOf(el?: Element | null) {
  if (!el) return { x: 0.5, y: 0.6 }
  const r = el.getBoundingClientRect()
  return { x: (r.left + r.width / 2) / window.innerWidth, y: (r.top + r.height / 2) / window.innerHeight }
}

// ─── Daily tally (shown in the win badge) ────────────────────────────────────

const TALLY_KEY = 'preparena_daily_tally'

function bumpToday(): number {
  const today = new Date().toISOString().slice(0, 10)
  let t: { day: string; count: number } = { day: today, count: 0 }
  try {
    const saved = JSON.parse(localStorage.getItem(TALLY_KEY) ?? 'null')
    if (saved?.day === today) t = saved
  } catch {
    // ignore
  }
  t.count += 1
  localStorage.setItem(TALLY_KEY, JSON.stringify(t))
  return t.count
}

export function todayCount(): number {
  try {
    const saved = JSON.parse(localStorage.getItem(TALLY_KEY) ?? 'null')
    return saved?.day === new Date().toISOString().slice(0, 10) ? saved.count : 0
  } catch {
    return 0
  }
}

// ─── Wins ─────────────────────────────────────────────────────────────────────

/** One lecture / note finished. */
export function celebrateItem(opts: { title: string; kind?: 'video' | 'note'; from?: Element | null }) {
  const n = bumpToday()
  if (!reducedMotion()) {
    void confetti({
      particleCount: 45,
      spread: 60,
      startVelocity: 32,
      scalar: 0.8,
      ticks: 120,
      origin: originOf(opts.from),
      colors: COLORS,
      disableForReducedMotion: true,
    })
  }
  vibrate(30)
  feedback.push({
    tone: 'win',
    title: opts.kind === 'note' ? 'Notes reviewed' : 'Lecture complete',
    detail: opts.title,
    badge: `+1 · ${n} today`,
    duration: 3800,
  })
}

const MILESTONE_COPY: Record<number, string> = {
  25: 'A quarter of the way there',
  50: 'Halfway through',
  75: 'Three quarters done, the finish line is close',
}

/** 25 / 50 / 75 % of a course. */
export function celebrateMilestone(course: string, pct: 25 | 50 | 75) {
  bumpToday()
  if (!reducedMotion()) {
    const fire = (x: number, angle: number) =>
      confetti({ particleCount: 60, angle, spread: 55, origin: { x, y: 0.75 }, colors: COLORS, disableForReducedMotion: true })
    void fire(0, 60)
    void fire(1, 120)
  }
  vibrate([30, 40, 30])
  feedback.push({ tone: 'big-win', title: `${pct}% of ${course}`, detail: MILESTONE_COPY[pct], badge: `${pct}%`, duration: 5000 })
}

/** Whole course finished. */
export function celebrateCourse(course: string) {
  bumpToday()
  if (!reducedMotion()) {
    const end = Date.now() + 1600
    const frame = () => {
      void confetti({ particleCount: 7, angle: 60, spread: 70, origin: { x: 0, y: 0.7 }, colors: COLORS, disableForReducedMotion: true })
      void confetti({ particleCount: 7, angle: 120, spread: 70, origin: { x: 1, y: 0.7 }, colors: COLORS, disableForReducedMotion: true })
      if (Date.now() < end) requestAnimationFrame(frame)
    }
    frame()
  }
  vibrate([40, 60, 40, 60, 120])
  feedback.push({ tone: 'big-win', title: 'Course complete!', detail: course, badge: '🏆', duration: 7000 })
}

/** Works out which milestone (if any) a completion just crossed. */
export function crossedMilestone(doneBefore: number, doneAfter: number, total: number): 25 | 50 | 75 | 100 | null {
  if (total <= 1 || doneAfter <= doneBefore) return null
  if (doneAfter === total) return 100
  for (const m of [75, 50, 25] as const) {
    const need = Math.ceil((m / 100) * total)
    if (doneBefore < need && doneAfter >= need) return m
  }
  return null
}

/** Celebrate a completion at the right size for where it puts the course. */
export function celebrateProgress(opts: {
  title: string
  course: string
  doneBefore: number
  doneAfter: number
  total: number
  kind?: 'video' | 'note'
  from?: Element | null
}) {
  const m = crossedMilestone(opts.doneBefore, opts.doneAfter, opts.total)
  if (m === 100) celebrateCourse(opts.course)
  else if (m) celebrateMilestone(opts.course, m)
  else celebrateItem({ title: opts.title, kind: opts.kind, from: opts.from })
}

// ─── Cutting corners ─────────────────────────────────────────────────────────

/** Marking something done that was barely watched: ask before counting it. */
export function confirmSkimmedComplete(opts: {
  watchedSeconds: number
  durationSeconds: number
  onConfirm: () => void
}) {
  vibrate([60, 40, 60])
  const mins = (s: number) => (s < 60 ? `${Math.round(s)} sec` : `${Math.round(s / 60)} min`)
  const id = feedback.push({
    tone: 'fail',
    title: 'You barely watched this',
    detail: `${mins(opts.watchedSeconds)} watched of ${mins(opts.durationSeconds)}. Ticking it off won't put it in your head.`,
    duration: 0,
    actions: [
      { label: 'Keep watching', onClick: () => feedback.dismiss(id), variant: 'primary' },
      {
        label: 'Mark anyway',
        onClick: () => {
          feedback.dismiss(id)
          opts.onConfirm()
        },
        variant: 'ghost',
      },
    ] satisfies FeedbackAction[],
  })
}

/** Jumped to the end of a lecture without watching it. */
export function warnSkimmedToEnd(title: string) {
  vibrate([60, 40, 60])
  feedback.push({
    tone: 'fail',
    title: 'Not counted as done',
    detail: `You jumped to the end of "${title}" without watching most of it.`,
    duration: 6000,
  })
}

/** Repeatedly skipping far ahead. */
export function warnSkippingAhead(skippedSeconds: number) {
  feedback.push({
    tone: 'warn',
    title: 'Skimming isn’t studying',
    detail: `You skipped ${Math.round(skippedSeconds / 60)} min ahead. Slow down or bump the speed to 1.5× instead.`,
    duration: 5000,
  })
}

/** Unmarking something as done. */
export function noteUndone(title: string) {
  feedback.push({ tone: 'warn', title: 'Marked as not done', detail: title, duration: 2500 })
}

/** Share of a video actually played; used to decide whether a completion is honest. */
export const HONEST_WATCH_RATIO = 0.5
