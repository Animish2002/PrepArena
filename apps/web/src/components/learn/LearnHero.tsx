import { useEffect, useState } from 'react'
import { animate, motion, useMotionValue, useTransform } from 'motion/react'
import { IconFlame, IconClockHour4, IconCircleCheck, IconPlayerPlay, IconMoodSad } from '@tabler/icons-react'

export interface LearnStats {
  lecturesDone: number
  lecturesTotal: number
  secondsWatched: number
  coursesInProgress: number
  coursesDone: number
  doneToday: number
}

function Counter({ value, format = (n: number) => String(Math.round(n)) }: { value: number; format?: (n: number) => string }) {
  const mv = useMotionValue(0)
  const text = useTransform(mv, format)
  useEffect(() => {
    const controls = animate(mv, value, { duration: 1.1, ease: 'easeOut' })
    return () => controls.stop()
  }, [mv, value])
  return <motion.span className="tabular-nums">{text}</motion.span>
}

const hours = (s: number) => {
  const h = s / 3600
  return h >= 10 ? `${Math.round(h)}h` : h >= 1 ? `${h.toFixed(1)}h` : `${Math.round(s / 60)}m`
}

function Ring({ pct }: { pct: number }) {
  const r = 34
  const c = 2 * Math.PI * r
  return (
    <div className="relative w-24 h-24 shrink-0">
      <svg viewBox="0 0 80 80" className="w-full h-full -rotate-90">
        <defs>
          <linearGradient id="learn-ring" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="var(--color-accent)" />
            <stop offset="100%" stopColor="#22d3ee" />
          </linearGradient>
        </defs>
        <circle cx="40" cy="40" r={r} fill="none" stroke="var(--color-border)" strokeWidth="6" />
        <motion.circle
          cx="40"
          cy="40"
          r={r}
          fill="none"
          stroke="url(#learn-ring)"
          strokeWidth="6"
          strokeLinecap="round"
          strokeDasharray={c}
          initial={{ strokeDashoffset: c }}
          animate={{ strokeDashoffset: c - (c * pct) / 100 }}
          transition={{ duration: 1.3, ease: 'easeOut' }}
          style={{ filter: 'drop-shadow(0 0 6px rgba(129,140,248,0.6))' }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-xl font-bold text-(--color-text-primary)">
          <Counter value={pct} />%
        </span>
        <span className="text-[9px] uppercase tracking-widest text-(--color-text-secondary)">overall</span>
      </div>
    </div>
  )
}

function Stat({ icon: Icon, label, children, tint }: { icon: typeof IconFlame; label: string; children: React.ReactNode; tint: string }) {
  return (
    <motion.div
      whileHover={{ y: -2 }}
      className="flex items-center gap-2.5 px-3 py-2.5 rounded-xl bg-(--color-surface)/70 border border-(--color-border) backdrop-blur"
    >
      <span className={`w-8 h-8 rounded-lg flex items-center justify-center ${tint}`}>
        <Icon size={16} />
      </span>
      <div className="min-w-0">
        <p className="text-base font-bold leading-tight text-(--color-text-primary)">{children}</p>
        <p className="text-[10px] uppercase tracking-wider text-(--color-text-secondary) leading-tight">{label}</p>
      </div>
    </motion.div>
  )
}

/** Learn page header: glowing panel with the numbers that say whether you're moving. */
export default function LearnHero({ stats, action }: { stats: LearnStats | null; action?: React.ReactNode }) {
  const [now] = useState(() => new Date().getHours())
  const pct = stats && stats.lecturesTotal > 0 ? Math.round((stats.lecturesDone / stats.lecturesTotal) * 100) : 0
  const greeting = now < 12 ? 'Good morning' : now < 18 ? 'Good afternoon' : 'Good evening'
  const idleToday = stats !== null && stats.doneToday === 0

  return (
    <div className="relative overflow-hidden rounded-3xl border border-(--color-border) bg-(--color-surface) p-5 sm:p-6">
      {/* glow mesh + grid */}
      <div className="pointer-events-none absolute -top-24 -right-16 w-72 h-72 rounded-full bg-(--color-accent)/25 blur-3xl pa-glow" />
      <div className="pointer-events-none absolute -bottom-28 -left-20 w-72 h-72 rounded-full bg-cyan-400/15 blur-3xl pa-glow" />
      <div
        className="pointer-events-none absolute inset-0 opacity-[0.07]"
        style={{
          backgroundImage:
            'linear-gradient(var(--color-text-primary) 1px, transparent 1px), linear-gradient(90deg, var(--color-text-primary) 1px, transparent 1px)',
          backgroundSize: '28px 28px',
          maskImage: 'radial-gradient(ellipse at top right, black, transparent 70%)',
        }}
      />

      <div className="relative flex flex-col 2xl:flex-row 2xl:items-center gap-5">
        <div className="flex items-center gap-4 flex-1 min-w-0">
          <Ring pct={pct} />
          <div className="min-w-0">
            <p className="text-xs font-medium text-(--color-text-secondary)">{greeting}</p>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight bg-linear-to-r from-(--color-text-primary) via-(--color-accent) to-cyan-400 bg-clip-text text-transparent">
              Learn
            </h1>
            {stats &&
              (idleToday ? (
                <p className="mt-1 flex items-center gap-1.5 text-xs text-amber-500">
                  <IconMoodSad size={14} /> Nothing finished today yet. One lecture keeps the momentum.
                </p>
              ) : (
                <p className="mt-1 flex items-center gap-1.5 text-xs text-emerald-500">
                  <IconFlame size={14} className="pa-glow" /> {stats.doneToday} finished today. Keep it rolling.
                </p>
              ))}
          </div>
          {action && <div className="ml-auto self-start 2xl:hidden">{action}</div>}
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-2 2xl:w-[600px] 2xl:shrink-0">
          <Stat icon={IconCircleCheck} label="Lectures done" tint="bg-emerald-500/15 text-emerald-500">
            {stats ? <Counter value={stats.lecturesDone} /> : '–'}
            <span className="text-xs font-medium text-(--color-text-secondary)"> / {stats?.lecturesTotal ?? '–'}</span>
          </Stat>
          <Stat icon={IconClockHour4} label="Watched" tint="bg-cyan-500/15 text-cyan-500">
            {stats ? <Counter value={stats.secondsWatched} format={hours} /> : '–'}
          </Stat>
          <Stat icon={IconPlayerPlay} label="In progress" tint="bg-(--color-accent)/15 text-(--color-accent)">
            {stats ? <Counter value={stats.coursesInProgress} /> : '–'}
          </Stat>
          <Stat icon={IconFlame} label="Courses finished" tint="bg-amber-500/15 text-amber-500">
            {stats ? <Counter value={stats.coursesDone} /> : '–'}
          </Stat>
        </div>
        {action && <div className="hidden 2xl:block self-start">{action}</div>}
      </div>
    </div>
  )
}
