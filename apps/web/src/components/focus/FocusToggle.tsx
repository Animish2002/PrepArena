import { useEffect, useState } from 'react'
import { IconLoader2, IconTarget } from '@tabler/icons-react'
import { useFocusStore } from '../../store/focusStore'
import { roadmapApi } from '../../lib/roadmap'
import { formatElapsed } from '../../lib/focus'

/** Top-bar control: start a focus session, or show its clock and end it. */
export default function FocusToggle() {
  const session = useFocusStore((s) => s.session)
  const start = useFocusStore((s) => s.start)
  const end = useFocusStore((s) => s.end)
  const [starting, setStarting] = useState(false)
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    if (!session) return
    const t = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(t)
  }, [session])

  async function begin() {
    setStarting(true)
    // The numbers make the warnings hit harder, but a failed fetch must not block studying
    const progress = await roadmapApi.progress().catch(() => null)
    start(progress)
    setNow(Date.now())
    setStarting(false)
  }

  if (!session) {
    return (
      <button
        onClick={begin}
        disabled={starting}
        title="Start a focus session — leaving the tab or long pauses will be called out"
        className="flex items-center gap-1.5 px-2.5 py-1 rounded-full border border-(--color-border) text-xs font-semibold text-(--color-text-secondary) hover:text-red-500 hover:border-red-500/40 transition-colors disabled:opacity-50"
      >
        {starting ? <IconLoader2 size={13} className="animate-spin" /> : <IconTarget size={13} />}
        <span className="hidden sm:inline">Focus</span>
      </button>
    )
  }

  const count = session.distractions.length
  return (
    <button
      onClick={end}
      title="End focus session"
      className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-red-500/10 text-red-500 text-xs font-semibold tabular-nums hover:bg-red-500/20 transition-colors"
    >
      <span className="relative flex w-2 h-2">
        <span className="absolute inline-flex w-full h-full rounded-full bg-red-500 opacity-75 animate-ping" />
        <span className="relative inline-flex w-2 h-2 rounded-full bg-red-500" />
      </span>
      {formatElapsed(now - session.startedAt)}
      {count > 0 && <span className="opacity-70">· {count}✕</span>}
      <span className="hidden sm:inline opacity-70">· End</span>
    </button>
  )
}
