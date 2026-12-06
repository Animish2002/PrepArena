import { useEffect } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { useFocusStore } from '../../store/focusStore'
import { FOCUS_RULES, sessionVerdict } from '../../lib/focus'
import FocusAlertView, { FactsGrid } from './FocusAlertView'

const AWAY_TITLE = '⚠ Come back — focus session running'

/** Counts tab switches during a focus session and shows the resulting alerts. */
export default function FocusMonitor() {
  const active = useFocusStore((s) => s.session !== null)
  const alert = useFocusStore((s) => s.alert)
  const summary = useFocusStore((s) => s.summary)
  const recordDistraction = useFocusStore((s) => s.recordDistraction)
  const dismissAlert = useFocusStore((s) => s.dismissAlert)
  const dismissSummary = useFocusStore((s) => s.dismissSummary)

  useEffect(() => {
    if (!active) return
    let hiddenAt: number | null = null
    let originalTitle = document.title

    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        hiddenAt = Date.now()
        originalTitle = document.title
        document.title = AWAY_TITLE
        return
      }
      document.title = originalTitle
      if (hiddenAt == null) return
      const away = Date.now() - hiddenAt
      hiddenAt = null
      if (away >= FOCUS_RULES.minAwayMs) recordDistraction('tab', away)
    }

    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      if (hiddenAt != null) document.title = originalTitle
    }
  }, [active, recordDistraction])

  return (
    <>
      <FocusAlertView alert={alert} onDismiss={dismissAlert} />

      <AnimatePresence>
        {summary && (
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby="focus-summary-title"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[100] overflow-y-auto bg-zinc-950/97 backdrop-blur-sm text-white"
          >
            <div className="min-h-full w-full max-w-2xl mx-auto flex flex-col justify-center gap-5 px-4 py-10 sm:px-8">
              <p className="text-xs font-bold uppercase tracking-[0.2em] text-white/50">
                Session over · {summary.sessionMinutes} min
              </p>
              <h2 id="focus-summary-title" className="text-3xl sm:text-4xl font-black leading-tight">
                {sessionVerdict(summary)}
              </h2>
              <FactsGrid facts={summary} />
              <button
                onClick={dismissSummary}
                autoFocus
                className="w-full sm:w-auto self-start px-6 py-3 rounded-xl font-bold text-sm bg-white text-zinc-900 hover:bg-white/90"
              >
                Close
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  )
}
