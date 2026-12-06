import { useEffect } from 'react'
import { useFocusStore } from '../store/focusStore'
import { FOCUS_RULES } from '../lib/focus'

/**
 * During a focus session, a video left paused past the grace period counts as a
 * break. `playing` is null until playback has started once, so opening a page
 * and not pressing play yet isn't punished.
 */
export function useFocusBreakWatch(playing: boolean | null) {
  const active = useFocusStore((s) => s.session !== null)
  const recordDistraction = useFocusStore((s) => s.recordDistraction)

  useEffect(() => {
    if (!active || playing !== false) return
    const t = window.setTimeout(() => {
      // Paused and then left the tab: the tab switch is counted on return instead
      if (document.visibilityState === 'visible') recordDistraction('break', FOCUS_RULES.pauseGraceMs)
    }, FOCUS_RULES.pauseGraceMs)
    return () => window.clearTimeout(t)
  }, [active, playing, recordDistraction])
}
