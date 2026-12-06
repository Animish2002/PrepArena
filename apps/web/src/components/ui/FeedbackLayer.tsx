import { useEffect } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion } from 'motion/react'
import { IconTrophy, IconSparkles, IconAlertTriangle, IconX, IconHandStop } from '@tabler/icons-react'
import { useFeedbackStore, type Feedback } from '../../store/feedbackStore'

const TONES = {
  win: {
    ring: '#34d399',
    icon: IconSparkles,
    iconCls: 'text-emerald-400 bg-emerald-400/15',
    glow: 'shadow-[0_0_40px_-8px_rgba(52,211,153,0.55)]',
    badge: 'bg-emerald-400/15 text-emerald-300',
  },
  'big-win': {
    ring: '#a78bfa',
    icon: IconTrophy,
    iconCls: 'text-amber-300 bg-amber-300/15',
    glow: 'shadow-[0_0_60px_-6px_rgba(167,139,250,0.7)]',
    badge: 'bg-amber-300/15 text-amber-200',
  },
  warn: {
    ring: '#fbbf24',
    icon: IconAlertTriangle,
    iconCls: 'text-amber-400 bg-amber-400/15',
    glow: 'shadow-[0_0_36px_-10px_rgba(251,191,36,0.5)]',
    badge: 'bg-amber-400/15 text-amber-300',
  },
  fail: {
    ring: '#f87171',
    icon: IconHandStop,
    iconCls: 'text-red-400 bg-red-400/15',
    glow: 'shadow-[0_0_40px_-8px_rgba(248,113,113,0.6)]',
    badge: 'bg-red-400/15 text-red-300',
  },
} as const

function FeedbackCard({ item }: { item: Feedback }) {
  const dismiss = useFeedbackStore((s) => s.dismiss)
  const t = TONES[item.tone]
  const Icon = t.icon
  const negative = item.tone === 'fail' || item.tone === 'warn'

  useEffect(() => {
    if (!item.duration) return
    const id = window.setTimeout(() => dismiss(item.id), item.duration)
    return () => window.clearTimeout(id)
  }, [item.id, item.duration, dismiss])

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: -24, scale: 0.92, filter: 'blur(6px)' }}
      animate={{ opacity: 1, y: 0, scale: 1, filter: 'blur(0px)' }}
      exit={{ opacity: 0, y: -16, scale: 0.95, filter: 'blur(4px)' }}
      transition={{ type: 'spring', damping: 22, stiffness: 320 }}
      role={negative ? 'alert' : 'status'}
      className="pointer-events-auto w-full"
    >
      <div
        className={`pa-ring ${item.tone === 'fail' ? 'pa-shake' : ''} rounded-2xl ${t.glow}`}
        style={{ ['--pa-ring-color' as string]: t.ring }}
      >
        <div className="relative overflow-hidden rounded-2xl border border-white/10 bg-zinc-950/85 backdrop-blur-xl px-4 py-3 text-white">
          {/* soft colour wash */}
          <div
            className="pointer-events-none absolute -top-10 -left-10 w-40 h-40 rounded-full blur-3xl opacity-30 pa-glow"
            style={{ background: t.ring }}
          />
          <div className="relative flex items-start gap-3">
            <span className={`relative shrink-0 w-9 h-9 rounded-xl flex items-center justify-center ${t.iconCls} pa-pop`}>
              <Icon size={19} />
              {item.badge && !negative && (
                <span className="pa-float-up absolute -top-2 left-1/2 -translate-x-1/2 text-[11px] font-bold text-emerald-300 whitespace-nowrap">
                  {item.badge.split(' ')[0]}
                </span>
              )}
            </span>
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <p className="text-sm font-semibold leading-tight">{item.title}</p>
                {item.badge && (
                  <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full tabular-nums ${t.badge}`}>{item.badge}</span>
                )}
              </div>
              {item.detail && <p className="mt-0.5 text-xs text-white/65 leading-snug line-clamp-2">{item.detail}</p>}
              {item.actions && item.actions.length > 0 && (
                <div className="flex gap-2 mt-2.5">
                  {item.actions.map((a) => (
                    <button
                      key={a.label}
                      onClick={a.onClick}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                        a.variant === 'primary'
                          ? 'bg-white text-zinc-900 hover:bg-white/90'
                          : a.variant === 'danger'
                            ? 'bg-red-500/90 text-white hover:bg-red-500'
                            : 'bg-white/10 text-white/80 hover:bg-white/20'
                      }`}
                    >
                      {a.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <button
              onClick={() => dismiss(item.id)}
              aria-label="Dismiss"
              className="shrink-0 p-1 rounded-md text-white/50 hover:text-white hover:bg-white/10"
            >
              <IconX size={14} />
            </button>
          </div>
          {/* time-left bar */}
          {!!item.duration && (
            <motion.div
              className="absolute bottom-0 left-0 h-0.5"
              style={{ background: t.ring }}
              initial={{ width: '100%' }}
              animate={{ width: '0%' }}
              transition={{ duration: item.duration / 1000, ease: 'linear' }}
            />
          )}
        </div>
      </div>
    </motion.div>
  )
}

/** Mounted once in AppLayout; shows wins and corner-cutting warnings. */
export default function FeedbackLayer() {
  const items = useFeedbackStore((s) => s.items)
  return createPortal(
    <div className="pointer-events-none fixed z-[60] top-3 inset-x-3 sm:inset-x-auto sm:right-4 sm:top-16 flex flex-col items-center sm:items-end gap-2 sm:w-[380px]">
      <AnimatePresence initial={false}>
        {items.map((i) => (
          <FeedbackCard key={i.id} item={i} />
        ))}
      </AnimatePresence>
    </div>,
    document.body,
  )
}
