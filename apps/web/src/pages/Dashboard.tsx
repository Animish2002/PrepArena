import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { IconCheck, IconFlame, IconBolt, IconCalendar, IconUsers, IconX, IconMedal } from '@tabler/icons-react'
import { motion, AnimatePresence } from 'motion/react'
import { useProgressStore, type TopicStat } from '../store/progressStore'
import { useFriendStore } from '../store/friendStore'
import api from '../lib/api'
import ActivityFeed from '../components/feed/ActivityFeed'
import { SOCIAL_FEATURES } from '../lib/features'

interface Revision {
  id: string
  problemId: string
  title: string
  topic: string
  difficulty: 'easy' | 'medium' | 'hard'
  dueDate: number
}

interface DailyMission {
  easy: boolean
  medium: boolean
  revision: boolean
  allDone: boolean
  xpReward: number
}

const DIFF_BADGE: Record<string, string> = {
  easy: 'bg-emerald-500/10 text-emerald-500',
  medium: 'bg-amber-500/10 text-amber-500',
  hard: 'bg-red-500/10 text-red-500',
}

function computeCurrentStreak(activeDates: string[]): number {
  if (activeDates.length === 0) return 0
  const dateSet = new Set(activeDates)
  let streak = 0
  const today = new Date()
  for (let i = 0; i < 365; i++) {
    const d = new Date(today)
    d.setDate(d.getDate() - i)
    if (dateSet.has(d.toISOString().slice(0, 10))) {
      streak++
    } else {
      break
    }
  }
  return streak
}

function StreakCalendar({ activeDates }: { activeDates: string[] }) {
  const dateSet = new Set(activeDates)
  const today = new Date()
  const cells = Array.from({ length: 30 }, (_, i) => {
    const d = new Date(today)
    d.setDate(d.getDate() - (29 - i))
    const str = d.toISOString().slice(0, 10)
    return { date: str, active: dateSet.has(str), isToday: i === 29 }
  })

  return (
    <div className="grid grid-cols-10 gap-1.5">
      {cells.map(({ date, active, isToday }) => (
        <div
          key={date}
          title={date}
          className={[
            'h-6 rounded-md transition-colors',
            active
              ? 'bg-emerald-500'
              : isToday
                ? 'bg-(--color-cell-today) ring-2 ring-(--color-accent)/70'
                : 'bg-(--color-cell-empty)',
          ].join(' ')}
        />
      ))}
    </div>
  )
}

const TOPICS_PREVIEW = 8

/** Most-progressed topics first, collapsed to a preview so the dashboard stays scannable. */
function TopicProgressList({ topics }: { topics: TopicStat[] }) {
  const [expanded, setExpanded] = useState(false)
  const ratio = (t: TopicStat) => (t.total > 0 ? t.solved / t.total : 0)
  const sorted = [...topics].sort((a, b) => ratio(b) - ratio(a) || b.solved - a.solved || a.topic.localeCompare(b.topic))
  const visible = expanded ? sorted : sorted.slice(0, TOPICS_PREVIEW)

  return (
    <div className="space-y-3">
      {visible.map((t) => (
        <div key={t.topic}>
          <div className="flex items-center justify-between text-xs mb-1.5">
            <span className="text-(--color-text-primary) font-medium truncate">{t.topic}</span>
            <span className="text-(--color-text-secondary) ml-3 shrink-0 tabular-nums">
              {t.solved}/{t.total}
            </span>
          </div>
          <div className="h-1.5 rounded-full bg-(--color-border)">
            <div
              className="h-full rounded-full bg-(--color-accent) transition-all duration-700"
              style={{ width: `${Math.round(ratio(t) * 100)}%` }}
            />
          </div>
        </div>
      ))}
      {sorted.length > TOPICS_PREVIEW && (
        <button
          onClick={() => setExpanded((e) => !e)}
          className="text-xs font-semibold text-(--color-accent) hover:underline"
        >
          {expanded ? 'Show less' : `Show all ${sorted.length} topics`}
        </button>
      )}
    </div>
  )
}

function MissionTask({ label, done }: { label: string; done: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <div
        className={[
          'w-5 h-5 rounded-full border-2 flex items-center justify-center transition-colors shrink-0',
          done ? 'border-emerald-500 bg-emerald-500' : 'border-(--color-border) bg-(--color-bg)',
        ].join(' ')}
      >
        {done && <IconCheck size={10} className="text-white" strokeWidth={3} />}
      </div>
      <span
        className={[
          'text-sm transition-colors',
          done ? 'line-through text-(--color-text-secondary)' : 'text-(--color-text-primary)',
        ].join(' ')}
      >
        {label}
      </span>
    </div>
  )
}

interface ActiveChallenge {
  title: string
  problemsSolved: number
  totalProblems: number
  completed: boolean
  badgeName: string
  weekEnd: number
  xpReward: number
}

export default function DashboardPage() {
  const navigate = useNavigate()
  const { stats, fetchStats } = useProgressStore()
  const pendingCount = useFriendStore((s) => s.pendingCount)
  const [bannerDismissed, setBannerDismissed] = useState(false)
  const [revisions, setRevisions] = useState<Revision[]>([])
  const [revisionCount, setRevisionCount] = useState(0)
  const [completingId, setCompletingId] = useState<string | null>(null)
  const [activeDates, setActiveDates] = useState<string[]>([])
  const [mission, setMission] = useState<DailyMission | null>(null)
  const [streak, setStreak] = useState(0)
  const [activeChallenge, setActiveChallenge] = useState<ActiveChallenge | null>(null)

  useEffect(() => {
    fetchStats()
    api
      .get<{ revisions: Revision[]; count: number }>('/api/progress/revisions/today')
      .then((r) => {
        setRevisions(r.data.revisions)
        setRevisionCount(r.data.count)
      })
      .catch(() => {})

    api
      .get<{ activeDates: string[] }>('/api/progress/activity-streak')
      .then((r) => {
        setActiveDates(r.data.activeDates)
        setStreak(computeCurrentStreak(r.data.activeDates))
      })
      .catch(() => setActiveDates([]))

    api
      .get<DailyMission>('/api/progress/daily-mission')
      .then((r) => setMission(r.data))
      .catch(() => setMission({ easy: false, medium: false, revision: false, allDone: false, xpReward: 150 }))

    api
      .get<{
        challenge: { title: string; weekEnd: number; xpReward: number; badgeName: string; totalProblems: number } | null
        user_completion: { problemsSolved: number; completed: boolean } | null
      }>('/api/challenges/current')
      .then((r) => {
        if (!r.data.challenge) return
        setActiveChallenge({
          title: r.data.challenge.title,
          weekEnd: r.data.challenge.weekEnd,
          xpReward: r.data.challenge.xpReward,
          badgeName: r.data.challenge.badgeName,
          totalProblems: r.data.challenge.totalProblems,
          problemsSolved: r.data.user_completion?.problemsSolved ?? 0,
          completed: r.data.user_completion?.completed ?? false,
        })
      })
      .catch(() => {})
  }, [fetchStats])

  const totalSolved = stats?.solvedByDifficulty.reduce((s, d) => s + d.solved, 0) ?? 0
  const totalProblems = stats?.totalByDifficulty.reduce((s, d) => s + d.total, 0) ?? 0
  const completePct = totalProblems > 0 ? Math.round((totalSolved / totalProblems) * 100) : 0

  async function completeRevision(id: string) {
    setCompletingId(id)
    try {
      await api.post(`/api/progress/revisions/${id}/complete`)
      setRevisions((rs) => rs.filter((r) => r.id !== id))
      setRevisionCount((n) => Math.max(0, n - 1))
    } finally {
      setCompletingId(null)
    }
  }

  return (
    <div className="space-y-6 max-w-7xl pb-20 lg:pb-0">
      {/* ── Friend request banner ─────────────────────────────────────────────── */}
      <AnimatePresence>
        {pendingCount > 0 && !bannerDismissed && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.2 }}
            className="flex items-center gap-3 px-4 py-3 rounded-xl bg-(--color-accent)/10 border border-(--color-accent)/25 text-(--color-accent)"
          >
            <IconUsers size={16} className="shrink-0" />
            <p className="text-sm font-medium flex-1">
              You have{' '}
              <span className="font-bold">{pendingCount}</span>{' '}
              pending friend {pendingCount === 1 ? 'request' : 'requests'}
            </p>
            <button
              onClick={() => navigate('/friends?tab=requests')}
              className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-(--color-accent)/15 hover:bg-(--color-accent)/25 transition-colors shrink-0"
            >
              View Requests →
            </button>
            <button
              onClick={() => setBannerDismissed(true)}
              className="p-1 rounded-lg opacity-60 hover:opacity-100 transition-opacity shrink-0"
              aria-label="Dismiss"
            >
              <IconX size={14} />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── Stat cards ────────────────────────────────────────────────────────── */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Challenge widget — replaces 4th stat card when a challenge is active */}
        <StatCard
          label="Problems Solved"
          value={`${totalSolved} / ${totalProblems}`}
          sub={`${completePct}% complete`}
          icon={<IconCheck size={18} strokeWidth={2} />}
          color="emerald"
        />
        <StatCard
          label="Current Streak"
          value={streak > 0 ? `${streak}` : '—'}
          sub="days in a row"
          icon={<IconFlame size={18} strokeWidth={2} />}
          color="orange"
        />
        <StatCard
          label="Weekly XP"
          value={(stats?.xp.weekly ?? 0).toLocaleString()}
          sub={`${(stats?.xp.total ?? 0).toLocaleString()} total`}
          icon={<IconBolt size={18} strokeWidth={2} />}
          color="amber"
        />
        {activeChallenge ? (
          <button
            onClick={() => navigate('/challenges')}
            className={`bg-(--color-surface) border rounded-xl p-4 text-left hover:scale-[1.02] transition-transform col-span-1 ${
              activeChallenge.completed
                ? 'border-amber-400/50 shadow-[0_0_0_1px_rgba(251,191,36,0.2)]'
                : 'border-(--color-border)'
            }`}
          >
            <div
              className={`w-8 h-8 rounded-lg flex items-center justify-center mb-3 ${
                activeChallenge.completed ? 'bg-amber-500/10 text-amber-500' : 'bg-(--color-accent)/10 text-(--color-accent)'
              }`}
            >
              {activeChallenge.completed ? <IconMedal size={18} strokeWidth={2} /> : <IconFlame size={18} strokeWidth={2} />}
            </div>
            <p className="text-lg font-bold text-(--color-text-primary) tabular-nums">
              {activeChallenge.problemsSolved} / {activeChallenge.totalProblems}
            </p>
            <p className="text-xs font-medium text-(--color-text-secondary) mt-0.5 truncate">
              {activeChallenge.title}
            </p>
            {activeChallenge.completed ? (
              <p className="text-xs text-amber-500 mt-1 font-semibold">{activeChallenge.badgeName} earned!</p>
            ) : (
              <p className="text-xs text-(--color-text-secondary) mt-1 opacity-70">
                View Challenge →
              </p>
            )}
          </button>
        ) : (
          <StatCard
            label="Revisions Due"
            value={revisionCount}
            sub="due today"
            icon={<IconCalendar size={18} strokeWidth={2} />}
            color="violet"
          />
        )}
      </div>

      {/* ── Daily Mission + Streak calendar ───────────────────────────────────── */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-(--color-surface) border border-(--color-border) rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-semibold text-(--color-text-primary) flex items-center gap-2">
              <span className="text-base">🎯</span>
              Today's Mission
            </h2>
            <span className="text-xs font-semibold text-amber-500 bg-amber-500/10 px-2 py-0.5 rounded-full">
              +{mission?.xpReward ?? 150} XP
            </span>
          </div>
          {mission ? (
            <div className="space-y-3">
              <MissionTask label="Solve 1 Easy problem" done={mission.easy} />
              <MissionTask label="Solve 1 Medium problem" done={mission.medium} />
              <MissionTask label="Complete 1 Revision" done={mission.revision} />
              {mission.allDone && (
                <p className="text-xs text-emerald-500 font-semibold pt-1">
                  ✓ Mission complete — XP awarded!
                </p>
              )}
            </div>
          ) : (
            <div className="space-y-3 animate-pulse">
              {[1, 2, 3].map((i) => (
                <div key={i} className="flex items-center gap-2.5">
                  <div className="w-5 h-5 rounded-full bg-(--color-border) opacity-40 shrink-0" />
                  <div className="h-4 bg-(--color-border) rounded w-40 opacity-40" />
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-(--color-surface) border border-(--color-border) rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-semibold text-(--color-text-primary)">
              Activity — Last 30 Days
            </h2>
            <span className="text-xs text-(--color-text-secondary)">
              {activeDates.length} active days
            </span>
          </div>
          <StreakCalendar activeDates={activeDates} />
          <p className="text-xs text-(--color-text-secondary) mt-2">
            {streak > 0
              ? `${streak} day${streak !== 1 ? 's' : ''} current streak`
              : 'Start solving to build your streak'}
          </p>
        </div>
      </div>

      {/* ── Main grid ─────────────────────────────────────────────────────────── */}
      <div className={`grid grid-cols-1 gap-6 ${SOCIAL_FEATURES ? 'lg:grid-cols-3' : ''}`}>
        <div
          className={`${SOCIAL_FEATURES ? 'lg:col-span-2' : ''} bg-(--color-surface) border border-(--color-border) rounded-xl p-5`}
        >
          <h2 className="text-sm font-semibold text-(--color-text-primary) mb-4">Topic Progress</h2>
          {stats && stats.topicBreakdown.length > 0 ? (
            <TopicProgressList topics={stats.topicBreakdown} />
          ) : (
            <p className="text-sm text-(--color-text-secondary) py-6 text-center">
              Start solving problems to see your progress here
            </p>
          )}
        </div>

        {SOCIAL_FEATURES && (
          <div className="bg-(--color-surface) border border-(--color-border) rounded-xl p-5">
            <h2 className="text-sm font-semibold text-(--color-text-primary) mb-4">Friend Activity</h2>
            <ActivityFeed />
          </div>
        )}
      </div>

      {/* ── Revisions due today ──────────────────────────────────────────────── */}
      {revisions.length > 0 && (
        <div className="bg-(--color-surface) border border-(--color-border) rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-semibold text-(--color-text-primary)">Today's Revisions</h2>
            <span className="text-xs text-(--color-text-secondary) bg-(--color-bg) px-2 py-0.5 rounded-full">
              {revisions.length} pending
            </span>
          </div>
          <div className="space-y-2">
            {revisions.map((rev) => (
              <div
                key={rev.id}
                className="flex items-center justify-between gap-3 p-3 rounded-lg bg-(--color-bg) border border-(--color-border)"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className={`text-xs font-semibold px-2 py-0.5 rounded-full shrink-0 ${DIFF_BADGE[rev.difficulty] ?? ''}`}
                  >
                    {rev.difficulty[0].toUpperCase()}
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-(--color-text-primary) truncate">{rev.title}</p>
                    <p className="text-xs text-(--color-text-secondary)">{rev.topic}</p>
                  </div>
                </div>
                <button
                  onClick={() => completeRevision(rev.id)}
                  disabled={completingId === rev.id}
                  className="shrink-0 text-xs font-semibold px-3 py-1.5 rounded-lg bg-(--color-accent)/10 text-(--color-accent) hover:bg-(--color-accent)/20 transition-colors disabled:opacity-50"
                >
                  {completingId === rev.id ? '…' : 'Done'}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

// ── Sub-components ─────────────────────────────────────────────────────────────

type Color = 'emerald' | 'orange' | 'amber' | 'violet'

const COLOR_MAP: Record<Color, { bg: string; text: string }> = {
  emerald: { bg: 'bg-emerald-500/10', text: 'text-emerald-500' },
  orange: { bg: 'bg-orange-500/10', text: 'text-orange-500' },
  amber: { bg: 'bg-amber-500/10', text: 'text-amber-500' },
  violet: { bg: 'bg-violet-500/10', text: 'text-violet-500' },
}

function StatCard({
  label,
  value,
  sub,
  icon,
  color,
}: {
  label: string
  value: string | number
  sub: string
  icon: React.ReactNode
  color: Color
}) {
  const { bg, text } = COLOR_MAP[color]
  return (
    <div className="bg-(--color-surface) border border-(--color-border) rounded-xl p-4">
      <div className={`w-8 h-8 rounded-lg ${bg} ${text} flex items-center justify-center mb-3`}>
        {icon}
      </div>
      <p className="text-2xl font-bold text-(--color-text-primary) tabular-nums">{value}</p>
      <p className="text-xs font-medium text-(--color-text-secondary) mt-0.5">{label}</p>
      <p className="text-xs text-(--color-text-secondary) mt-1 opacity-70">{sub}</p>
    </div>
  )
}
