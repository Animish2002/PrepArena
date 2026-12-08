import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { motion } from 'motion/react'
import {
  IconNotebook,
  IconSearch,
  IconBrandYoutube,
  IconFolder,
  IconBrush,
  IconPlayerPlay,
  IconX,
  IconFileText,
  IconPencil,
  IconCode,
} from '@tabler/icons-react'
import { listNotes, noteUrl, watchUrl, type NoteSource, type NoteSummary } from '../lib/notes'

type Filter = 'all' | NoteSource

function timeAgo(ms: number) {
  const s = Math.round((Date.now() - ms) / 1000)
  if (s < 60) return 'just now'
  if (s < 3600) return `${Math.floor(s / 60)}m ago`
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`
  if (s < 86400 * 30) return `${Math.floor(s / 86400)}d ago`
  return new Date(ms).toLocaleDateString()
}

function NoteCard({ note, index }: { note: NoteSummary; index: number }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0, transition: { delay: Math.min(index, 10) * 0.03 } }}
      whileHover={{ y: -3 }}
      className="group flex flex-col p-4 rounded-2xl bg-(--color-surface) border border-(--color-border) hover:border-(--color-accent)/40 hover:shadow-[0_12px_40px_-14px_rgba(99,102,241,0.45)] transition-[border-color,box-shadow]"
    >
      <Link to={noteUrl(note)} className="flex-1 min-w-0">
        <p className="text-sm font-semibold text-(--color-text-primary) line-clamp-2 group-hover:text-(--color-accent) transition-colors">
          {note.videoTitle}
        </p>
        <p className="mt-2 text-xs text-(--color-text-secondary) leading-relaxed line-clamp-4 whitespace-pre-line">
          {note.preview || (note.canvasElements ? 'Canvas drawing only' : '')}
        </p>
      </Link>
      <div className="flex items-center gap-2 mt-3 pt-3 border-t border-(--color-border) text-[11px] text-(--color-text-secondary)">
        {note.wordCount > 0 && (
          <span className="flex items-center gap-1">
            <IconFileText size={12} /> {note.wordCount} words
          </span>
        )}
        {note.canvasElements > 0 && (
          <span className="flex items-center gap-1 text-(--color-accent)">
            <IconBrush size={12} /> canvas
          </span>
        )}
        <span className="ml-auto">{timeAgo(note.updatedAt)}</span>
      </div>
      <div className="flex gap-2 mt-3">
        <Link
          to={noteUrl(note)}
          className="flex-1 flex items-center justify-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg bg-(--color-accent) text-white hover:opacity-90"
        >
          <IconPencil size={12} /> Open notes
        </Link>
        <Link
          to={watchUrl(note)}
          className="flex items-center justify-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg border border-(--color-border) text-(--color-text-primary) hover:border-(--color-accent)/50"
        >
          {note.source === 'problem' ? <IconCode size={12} /> : <IconPlayerPlay size={12} />}
          {note.source === 'problem' ? 'Problem' : 'Watch'}
        </Link>
      </div>
    </motion.div>
  )
}

/** All my notes, across YouTube playlists and uploaded courses. */
export default function NotesHubPage() {
  const [params, setParams] = useSearchParams()
  const filter = (params.get('source') as Filter) || 'all'
  const [query, setQuery] = useState(params.get('q') ?? '')
  const [notes, setNotes] = useState<NoteSummary[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  // server-side search, debounced
  useEffect(() => {
    let cancelled = false
    const t = window.setTimeout(() => {
      listNotes({ source: filter === 'all' ? undefined : filter, q: query.trim() || undefined })
        .then((n) => !cancelled && setNotes(n))
        .catch(() => !cancelled && setError('Could not load your notes.'))
    }, query ? 250 : 0)
    return () => {
      cancelled = true
      window.clearTimeout(t)
    }
  }, [filter, query])

  const setFilter = (f: Filter) => {
    const next = new URLSearchParams(params)
    if (f === 'all') next.delete('source')
    else next.set('source', f)
    setParams(next, { replace: true })
  }

  const groups = useMemo(() => {
    const map = new Map<string, { title: string; source: NoteSource; containerId: string; notes: NoteSummary[] }>()
    for (const n of notes ?? []) {
      const key = `${n.source}:${n.containerId}`
      const g = map.get(key) ?? { title: n.containerTitle, source: n.source, containerId: n.containerId, notes: [] }
      g.notes.push(n)
      map.set(key, g)
    }
    return [...map.values()]
  }, [notes])

  const totals = useMemo(
    () => ({
      notes: notes?.length ?? 0,
      words: (notes ?? []).reduce((s, n) => s + n.wordCount, 0),
      canvases: (notes ?? []).filter((n) => n.canvasElements > 0).length,
    }),
    [notes],
  )

  return (
    <div className="max-w-6xl space-y-6">
      {/* header */}
      <div className="relative overflow-hidden rounded-3xl border border-(--color-border) bg-(--color-surface) p-5 sm:p-6">
        <div className="pointer-events-none absolute -top-24 -right-16 w-72 h-72 rounded-full bg-(--color-accent)/20 blur-3xl pa-glow" />
        <div className="pointer-events-none absolute -bottom-28 -left-20 w-72 h-72 rounded-full bg-emerald-400/10 blur-3xl pa-glow" />
        <div className="relative flex flex-col sm:flex-row sm:items-end gap-4">
          <div className="flex-1">
            <h1 className="flex items-center gap-2 text-2xl sm:text-3xl font-bold tracking-tight text-(--color-text-primary)">
              <IconNotebook size={28} className="text-(--color-accent)" /> Notes
            </h1>
            <p className="text-sm text-(--color-text-secondary) mt-1">
              Everything you wrote and drew for videos and problems, filed by playlist, course and topic.
            </p>
          </div>
          <div className="flex gap-2">
            {[
              { label: 'notes', value: totals.notes },
              { label: 'words', value: totals.words },
              { label: 'canvases', value: totals.canvases },
            ].map((s) => (
              <div key={s.label} className="px-3 py-2 rounded-xl bg-(--color-bg)/70 border border-(--color-border) text-center min-w-20">
                <p className="text-lg font-bold text-(--color-text-primary) tabular-nums">{s.value.toLocaleString()}</p>
                <p className="text-[10px] uppercase tracking-wider text-(--color-text-secondary)">{s.label}</p>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* toolbar */}
      <div className="flex flex-col md:flex-row gap-2.5">
        <div className="relative flex-1">
          <IconSearch size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-(--color-text-secondary)" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search your notes…"
            className="w-full pl-9 pr-9 py-2.5 rounded-xl border border-(--color-border) bg-(--color-surface) text-sm focus:outline-none focus:border-(--color-accent)/60 focus:ring-2 focus:ring-(--color-accent)/15"
          />
          {query && (
            <button onClick={() => setQuery('')} aria-label="Clear search" className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-(--color-text-secondary)">
              <IconX size={14} />
            </button>
          )}
        </div>
        <div className="flex p-1 rounded-xl bg-(--color-surface) border border-(--color-border) shrink-0">
          {(
            [
              ['all', 'All', null],
              ['youtube', 'YouTube', IconBrandYoutube],
              ['r2', 'Uploaded', IconFolder],
              ['problem', 'Problems', IconCode],
            ] as const
          ).map(([f, label, Icon]) => (
            <button
              key={f}
              onClick={() => setFilter(f)}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs sm:text-sm font-medium transition-colors ${
                filter === f ? 'bg-(--color-accent)/10 text-(--color-accent)' : 'text-(--color-text-secondary) hover:text-(--color-text-primary)'
              }`}
            >
              {Icon && <Icon size={14} />} {label}
            </button>
          ))}
        </div>
      </div>

      {error && <p className="text-sm text-red-500">{error}</p>}

      {notes === null && !error ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-44 rounded-2xl bg-(--color-surface) border border-(--color-border) animate-pulse" />
          ))}
        </div>
      ) : groups.length === 0 ? (
        <div className="flex flex-col items-center text-center py-16 gap-3">
          <span className="w-16 h-16 rounded-2xl bg-(--color-accent)/10 text-(--color-accent) flex items-center justify-center">
            <IconNotebook size={30} />
          </span>
          <p className="text-base font-semibold text-(--color-text-primary)">{query ? 'No notes match that search' : 'No notes yet'}</p>
          <p className="text-sm text-(--color-text-secondary) max-w-sm">
            Open any video in <Link to="/learn" className="text-(--color-accent) hover:underline">Learn</Link> or any
            problem in <Link to="/problems" className="text-(--color-accent) hover:underline">Problems</Link> and use its notes
            panel. Type, dictate, or draw on the canvas.
          </p>
        </div>
      ) : (
        groups.map((g) => (
          <section key={`${g.source}:${g.containerId}`} className="space-y-3">
            <h2 className="flex items-center gap-2 text-sm font-semibold text-(--color-text-primary)">
              {g.source === 'youtube' ? (
                <IconBrandYoutube size={18} className="text-red-500" />
              ) : g.source === 'problem' ? (
                <IconCode size={18} className="text-emerald-500" />
              ) : (
                <IconFolder size={18} className="text-(--color-accent)" />
              )}
              <span className="truncate">{g.title}</span>
              <span className="text-xs font-normal text-(--color-text-secondary)">{g.notes.length}</span>
            </h2>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {g.notes.map((n, i) => (
                <NoteCard key={`${n.source}:${n.videoKey}`} note={n} index={i} />
              ))}
            </div>
          </section>
        ))
      )}
    </div>
  )
}
