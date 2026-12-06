import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { motion } from 'motion/react'
import { IconPlayerPlay, IconFolder, IconFileText, IconMovie, IconTrophy } from '@tabler/icons-react'
import ProgressBar from '../ui/ProgressBar'
import { formatBytes, subjectLabel, type LibraryItem } from '../../lib/library'

export interface Course {
  name: string
  items: LibraryItem[]
  videos: number
  notes: number
  done: number
  bytes: number
  lastTouched: number
  resume: LibraryItem
  subject: string | null
}

/** Groups library items into courses (one per R2 folder / collection). */
export function groupCourses(items: LibraryItem[]): Course[] {
  const map = new Map<string, LibraryItem[]>()
  for (const i of items) map.set(i.collection, [...(map.get(i.collection) ?? []), i])
  return [...map.entries()].map(([name, list]) => {
    const sorted = [...list].sort((a, b) => a.position - b.position)
    const touched = sorted
      .filter((i) => i.progress?.updatedAt)
      .sort((a, b) => (b.progress?.updatedAt ?? 0) - (a.progress?.updatedAt ?? 0))[0]
    // Same rule as YouTube playlists: last touched if unfinished, else first unfinished, else first
    const resume =
      touched && !touched.progress?.completed ? touched : (sorted.find((i) => !i.progress?.completed) ?? sorted[0])
    const subjects = [...new Set(sorted.map((i) => i.subject).filter(Boolean))]
    return {
      name,
      items: sorted,
      videos: sorted.filter((i) => i.kind === 'video').length,
      notes: sorted.filter((i) => i.kind === 'document').length,
      done: sorted.filter((i) => i.progress?.completed).length,
      bytes: sorted.reduce((s, i) => s + (i.sizeBytes ?? 0), 0),
      lastTouched: touched?.progress?.updatedAt ?? 0,
      resume,
      subject: subjects.length === 1 ? subjects[0]! : null,
    }
  })
}

function countLabel(c: Course) {
  const parts = []
  if (c.videos) parts.push(`${c.videos} ${c.videos === 1 ? 'video' : 'videos'}`)
  if (c.notes) parts.push(`${c.notes} ${c.notes === 1 ? 'note' : 'notes'}`)
  return parts.join(' · ')
}

/** Card styled like the YouTube PlaylistCard on the Learn page. */
export function CourseCard({ course }: { course: Course }) {
  const to = `/learn/item/${course.resume.id}`
  const allDone = course.done === course.items.length
  const onlyNotes = course.videos === 0
  const status = allDone ? 'Completed' : `${course.done}/${course.items.length} done`

  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      whileHover={{ y: -4 }}
      transition={{ type: 'spring', damping: 20, stiffness: 300 }}
      className={`group flex flex-col bg-(--color-surface) border rounded-2xl overflow-hidden transition-[border-color,box-shadow] duration-300 hover:shadow-[0_12px_40px_-12px_rgba(99,102,241,0.45)] ${
        allDone ? 'pa-ring border-emerald-500/30' : 'border-(--color-border) hover:border-(--color-accent)/40'
      }`}
      style={allDone ? { ['--pa-ring-color' as string]: '#34d399' } : undefined}
    >
      <Link
        to={to}
        className={`relative block aspect-video overflow-hidden bg-linear-to-br ${
          onlyNotes ? 'from-emerald-500/25 to-teal-500/5' : 'from-indigo-500/30 to-violet-500/5'
        }`}
      >
        <span className="absolute inset-0 m-auto w-14 h-14 rounded-2xl bg-(--color-surface)/80 backdrop-blur flex items-center justify-center text-(--color-accent) shadow-lg group-hover:scale-105 transition-transform">
          {onlyNotes ? <IconFileText size={28} /> : <IconMovie size={28} />}
        </span>
        {/* drifting light + grid for a little depth */}
        <span className="absolute -top-10 -right-10 w-32 h-32 rounded-full bg-cyan-400/25 blur-2xl pa-glow" />
        <span
          className="absolute inset-0 opacity-20"
          style={{
            backgroundImage:
              'linear-gradient(rgba(255,255,255,.15) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,.15) 1px, transparent 1px)',
            backgroundSize: '22px 22px',
          }}
        />
        <span className="absolute top-2 left-2 flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded-md bg-black/60 text-white">
          <IconFolder size={11} /> Uploaded
        </span>
        {allDone && (
          <span className="absolute top-2 right-2 flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500 text-white shadow-[0_0_14px_rgba(52,211,153,0.8)]">
            <IconTrophy size={11} /> Completed
          </span>
        )}
        <span className="absolute bottom-2 right-2 text-[11px] font-semibold px-1.5 py-0.5 rounded-md bg-black/75 text-white">
          {countLabel(course)}
        </span>
      </Link>

      <div className="flex-1 flex flex-col gap-3 p-4">
        <div className="min-w-0">
          <Link
            to={to}
            className="text-sm font-semibold text-(--color-text-primary) line-clamp-2 hover:text-(--color-accent)"
          >
            {course.name}
          </Link>
          <p className="text-xs text-(--color-text-secondary) mt-1 truncate">
            {formatBytes(course.bytes)}
            {course.subject && ` · ${subjectLabel(course.subject)}`}
          </p>
        </div>

        <div className="mt-auto space-y-1.5">
          <ProgressBar value={course.done} total={course.items.length} />
          <p className="text-xs text-(--color-text-secondary)">
            {status}
            {!allDone && course.lastTouched > 0 && ` · up next: ${course.resume.title}`}
          </p>
        </div>

        <Link
          to={to}
          className="flex items-center justify-center gap-1.5 text-xs font-semibold px-3 py-2 rounded-xl bg-(--color-accent) text-white hover:opacity-90 transition-opacity"
        >
          <IconPlayerPlay size={14} />
          {course.lastTouched ? 'Continue' : onlyNotes ? 'Open' : 'Start'}
        </Link>
      </div>
    </motion.div>
  )
}

export function useCourses(items: LibraryItem[] | null) {
  return useMemo(() => (items ? groupCourses(items) : []), [items])
}
