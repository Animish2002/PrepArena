// Focus mode: rules, escalation and the (deliberately blunt) copy.
// Pure functions only — the store and components decide when to call them.

import { ROADMAP, type RoadmapProgressResponse } from '@preParena/shared'

/** The goal every warning is measured against. */
export const GOAL = {
  outcome: '₹10 LPA backend offer in Pune',
  deadline: new Date('2027-03-31T23:59:59+05:30'),
  deadlineLabel: 'March 2027',
}

export const FOCUS_RULES = {
  /** Shorter tab switches (a misclick, alt-tab and straight back) are ignored */
  minAwayMs: 3_000,
  /** A video paused for longer than this counts as a break */
  pauseGraceMs: 90_000,
  /** A single absence this long goes straight to the full reality check */
  longAwayMs: 5 * 60_000,
  warnAt: 2,
  confrontAt: 3,
  /** From this many distractions on, dismissing requires typing the commitment */
  commitAt: 5,
  /** The reality check can't be dismissed before this */
  forcedReadMs: 5_000,
  /** Popular estimate of how long it takes to get back into deep focus after an interruption */
  refocusCostMin: 20,
}

export const COMMITMENT_PHRASE = 'I will not waste today'

export type DistractionKind = 'tab' | 'break'
export type AlertLevel = 'nudge' | 'warning' | 'confront'

export interface Distraction {
  kind: DistractionKind
  at: number
  durationMs: number
}

export function alertLevelFor(count: number, durationMs: number): AlertLevel {
  if (count >= FOCUS_RULES.confrontAt || durationMs >= FOCUS_RULES.longAwayMs) return 'confront'
  return count >= FOCUS_RULES.warnAt ? 'warning' : 'nudge'
}

// ─── Reality facts ────────────────────────────────────────────────────────────

const TOTAL_TOPICS = ROADMAP.reduce((sum, t) => sum + t.topics.length, 0)
const DAY_MS = 86_400_000

export interface RealityFacts {
  daysLeft: number
  topicsDone: number
  topicsTotal: number
  /** Roadmap topics that must be finished every remaining week to make the deadline */
  topicsPerWeek: number
  distractions: number
  sessionMinutes: number
  /** Rough focus lost to interruptions this session */
  minutesLost: number
}

export function realityFacts(
  progress: RoadmapProgressResponse | null,
  session: { startedAt: number; distractions: Distraction[] },
  now: number,
): RealityFacts {
  const topicsDone = progress
    ? Object.values(progress.topics).filter((t) => t.status === 'completed').length
    : 0
  const daysLeft = Math.max(0, Math.ceil((GOAL.deadline.getTime() - now) / DAY_MS))
  const weeksLeft = Math.max(1, daysLeft / 7)
  const distractions = session.distractions.length
  return {
    daysLeft,
    topicsDone,
    topicsTotal: TOTAL_TOPICS,
    topicsPerWeek: Math.ceil((TOTAL_TOPICS - topicsDone) / weeksLeft),
    distractions,
    sessionMinutes: Math.max(1, Math.round((now - session.startedAt) / 60_000)),
    minutesLost: distractions * FOCUS_RULES.refocusCostMin,
  }
}

// ─── Copy ─────────────────────────────────────────────────────────────────────

type Line = (f: RealityFacts, d: Distraction) => string

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

const away = (d: Distraction) =>
  d.kind === 'break'
    ? `paused for ${Math.round(d.durationMs / 60_000) || 1} min`
    : `gone for ${formatAway(d.durationMs)}`

const NUDGES: Line[] = [
  (_, d) => `You were ${away(d)}. The offer letter didn't go with you. Back to work.`,
  () => 'Nobody in Pune is hiring for "almost studied". Stay on this tab.',
  (f) => `${f.daysLeft} days left. That one didn't help. Don't do it again.`,
  () => 'Whatever was on that tab is not getting you hired.',
]

const BREAK_NUDGES: Line[] = [
  (_, d) => `Video ${away(d)}. That's not a break, that's quitting slowly. Press play.`,
  (f) => `The video is paused. The ${f.daysLeft}-day countdown isn't.`,
]

const WARNINGS: Line[] = [
  (f) => `${f.distractions} distractions in ${plural(f.sessionMinutes, 'minute')}. This is exactly how ${f.daysLeft} days quietly become zero.`,
  (f) => `It takes ~${FOCUS_RULES.refocusCostMin} minutes to get back into deep focus. You've already burned about ${f.minutesLost} this session.`,
  () => `You said ${GOAL.outcome} by ${GOAL.deadlineLabel}. What you're doing right now says you didn't mean it.`,
  () => 'Second time. Discipline is not a feeling you wait for — it is closing that tab.',
]

export const CONFRONT_HEADLINES = [
  'Stop lying to yourself.',
  'This is the moment you are losing.',
  'Nobody is coming to save you.',
  'Is this what you want to explain in a year?',
]

const CONFRONT_BODIES: Line[] = [
  (f) =>
    `${f.daysLeft} days until ${GOAL.deadlineLabel}. You've finished ${f.topicsDone} of ${f.topicsTotal} roadmap topics. ` +
    `To make it you need ${f.topicsPerWeek} topics every single week — starting today, not next Monday.`,
  () =>
    'Right now someone in Pune with the same degree is grinding their 300th problem. When the interview slot opens, ' +
    `they walk out with the ${GOAL.outcome}. You get the rejection email — and another year in the same chair.`,
  () =>
    'A year from now you will either be glad you pushed through today, or explaining to yourself — again — why you didn\'t. ' +
    'Same excuses. Same salary. Same regret.',
  () =>
    'Nobody is going to hand you this job for potential. Interviewers don\'t care how busy you were or how tired you felt. ' +
    'They care whether you can answer. Right now, you can\'t.',
  (f) =>
    `You have lost roughly ${f.minutesLost} minutes of focus this session. Do that every day until ${GOAL.deadlineLabel} ` +
    `and you will have thrown away weeks — the exact weeks you needed to get hired.`,
]

const pick = <T>(items: T[], seed: number) => items[Math.abs(seed) % items.length]!

export interface FocusAlert {
  level: AlertLevel
  headline: string
  body: string
  facts: RealityFacts
  /** Requires typing COMMITMENT_PHRASE to dismiss */
  requireCommitment: boolean
}

export function buildAlert(facts: RealityFacts, distraction: Distraction): FocusAlert {
  const level = alertLevelFor(facts.distractions, distraction.durationMs)
  const seed = facts.distractions + distraction.at
  if (level === 'confront') {
    return {
      level,
      headline: pick(CONFRONT_HEADLINES, seed),
      body: pick(CONFRONT_BODIES, seed)(facts, distraction),
      facts,
      requireCommitment: facts.distractions >= FOCUS_RULES.commitAt,
    }
  }
  const lines = level === 'warning' ? WARNINGS : distraction.kind === 'break' ? BREAK_NUDGES : NUDGES
  return {
    level,
    headline:
      level === 'warning'
        ? `Distraction #${facts.distractions}.`
        : distraction.kind === 'break' ? 'Break over.' : 'You left.',
    body: pick(lines, seed)(facts, distraction),
    facts,
    requireCommitment: false,
  }
}

/** The end-of-session verdict. */
export function sessionVerdict(facts: RealityFacts): string {
  if (facts.distractions === 0) {
    return facts.sessionMinutes >= 25
      ? `${facts.sessionMinutes} minutes, zero distractions. That's what it takes. Do it again tomorrow.`
      : `Clean, but ${plural(facts.sessionMinutes, 'minute')} is a warm-up, not a session. Go longer next time.`
  }
  if (facts.distractions <= 2) {
    return `${plural(facts.distractions, 'distraction')}. Not terrible — not good enough either. ${facts.daysLeft} days left.`
  }
  return `${facts.distractions} distractions in ${plural(facts.sessionMinutes, 'minute')}. That wasn't a study session, it was a study-themed break. Tomorrow you fix this.`
}

export function formatAway(ms: number): string {
  const s = Math.round(ms / 1000)
  return s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${s % 60}s`
}

export function formatElapsed(ms: number): string {
  const s = Math.floor(ms / 1000)
  const h = Math.floor(s / 3600)
  const mm = String(Math.floor((s % 3600) / 60)).padStart(2, '0')
  const ss = String(s % 60).padStart(2, '0')
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`
}
