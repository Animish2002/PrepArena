import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { IconAlertTriangle, IconFlame } from '@tabler/icons-react'
import { COMMITMENT_PHRASE, FOCUS_RULES, GOAL, type AlertLevel, type FocusAlert, type RealityFacts } from '../../lib/focus'

const LEVEL_STYLE: Record<AlertLevel, { label: string; accent: string; button: string; forcedReadMs: number }> = {
  nudge: { label: 'Focus check', accent: 'text-amber-400', button: 'bg-amber-500 hover:bg-amber-400 text-zinc-950', forcedReadMs: 0 },
  warning: { label: 'Warning', accent: 'text-orange-500', button: 'bg-orange-600 hover:bg-orange-500 text-white', forcedReadMs: 3_000 },
  confront: { label: 'Reality check', accent: 'text-red-500', button: 'bg-red-600 hover:bg-red-500 text-white', forcedReadMs: FOCUS_RULES.forcedReadMs },
}

function Fact({ value, label, danger }: { value: string; label: string; danger?: boolean }) {
  return (
    <div className="p-3 sm:p-4 rounded-2xl bg-white/5 border border-white/10 min-w-0">
      <p className={`text-2xl sm:text-3xl font-black tabular-nums ${danger ? 'text-red-500' : 'text-white'}`}>{value}</p>
      <p className="text-[11px] sm:text-xs uppercase tracking-wide text-white/55 mt-1 leading-snug">{label}</p>
    </div>
  )
}

export function FactsGrid({ facts }: { facts: RealityFacts }) {
  return (
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-3">
      <Fact value={String(facts.daysLeft)} label={`Days to ${GOAL.deadlineLabel}`} danger />
      <Fact value={`${facts.topicsDone}/${facts.topicsTotal}`} label="Roadmap topics done" />
      <Fact value={String(facts.topicsPerWeek)} label="Topics needed / week" danger />
      <Fact value={`${facts.distractions}`} label={`Distractions · ~${facts.minutesLost}m lost`} danger />
    </div>
  )
}

/** Every focus alert takes over the whole screen; severity sets the colour, forced read and commitment. */
function FullScreenAlert({ alert, onDismiss }: { alert: FocusAlert; onDismiss: () => void }) {
  const style = LEVEL_STYLE[alert.level]
  const [secondsLeft, setSecondsLeft] = useState(Math.ceil(style.forcedReadMs / 1000))
  const [typed, setTyped] = useState('')

  useEffect(() => {
    if (secondsLeft <= 0) return
    const t = window.setTimeout(() => setSecondsLeft((s) => s - 1), 1000)
    return () => window.clearTimeout(t)
  }, [secondsLeft])

  const committed = !alert.requireCommitment || typed.trim().toLowerCase() === COMMITMENT_PHRASE.toLowerCase()
  const canDismiss = secondsLeft <= 0 && committed
  const Icon = alert.level === 'confront' ? IconFlame : IconAlertTriangle

  return (
    <motion.div
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="focus-alert-title"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-[100] overflow-y-auto bg-zinc-950/97 backdrop-blur-sm text-white"
    >
      <div className="min-h-full flex items-center justify-center px-4 py-10 sm:px-8">
        <motion.div
          initial={{ scale: 0.96, y: 12 }}
          animate={{ scale: 1, y: 0 }}
          transition={{ delay: 0.1 }}
          className="w-full max-w-2xl space-y-5 sm:space-y-6"
        >
          <div className={`flex items-center gap-2 text-xs font-bold uppercase tracking-[0.2em] ${style.accent}`}>
            <Icon size={16} />
            {style.label}
          </div>

          <h2 id="focus-alert-title" className="text-3xl sm:text-5xl font-black leading-tight break-words">
            {alert.headline}
          </h2>

          <p className="text-base sm:text-lg leading-relaxed text-white/85">{alert.body}</p>

          <FactsGrid facts={alert.facts} />

          <p className="text-sm text-white/60">
            The goal: <span className="text-white font-semibold">{GOAL.outcome}</span> by {GOAL.deadlineLabel}. Every
            tab you open instead of studying is a vote against it.
          </p>

          {alert.requireCommitment && (
            <label className="block space-y-2">
              <span className="text-sm text-white/80">
                Type <span className="font-mono font-bold text-white">{COMMITMENT_PHRASE}</span> to get back in:
              </span>
              <input
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
                autoFocus
                autoComplete="off"
                autoCapitalize="off"
                spellCheck={false}
                onPaste={(e) => e.preventDefault()}
                className="w-full px-4 py-3 rounded-xl bg-white/5 border border-white/20 text-base text-white outline-none focus:border-red-500"
              />
            </label>
          )}

          <button
            onClick={onDismiss}
            disabled={!canDismiss}
            autoFocus={!alert.requireCommitment}
            className={`w-full sm:w-auto px-6 py-3 rounded-xl font-bold text-sm transition-colors disabled:bg-white/10 disabled:text-white/40 ${style.button}`}
          >
            {secondsLeft > 0 ? `Read it. ${secondsLeft}…` : committed ? "I'm back. Let's work." : 'Type it first'}
          </button>
        </motion.div>
      </div>
    </motion.div>
  )
}

export default function FocusAlertView({ alert, onDismiss }: { alert: FocusAlert | null; onDismiss: () => void }) {
  return (
    <AnimatePresence>
      {/* Keyed so a fresh distraction restarts the forced read */}
      {alert && <FullScreenAlert key={alert.facts.distractions} alert={alert} onDismiss={onDismiss} />}
    </AnimatePresence>
  )
}
