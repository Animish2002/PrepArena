import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { motion } from 'motion/react'
import {
  IconSearch,
  IconSettings,
  IconPlayerPlayFilled,
  IconBrandYoutubeFilled,
  IconFileTypePdf,
  IconMarkdown,
  IconFileText,
  IconFileWord,
  IconCircleCheckFilled,
  IconChevronDown,
  IconBooks,
  IconX,
} from '@tabler/icons-react'
import AdminPanel from '../components/library/AdminPanel'
import {
  SUBJECTS,
  TYPE_META,
  fetchLibrary,
  formatBytes,
  formatTime,
  progressPercent,
  subjectLabel,
  typeKey,
  type LibraryItem,
} from '../lib/library'

type KindFilter = 'all' | 'video' | 'document'

export default function LibraryPage() {
  const [items, setItems] = useState<LibraryItem[] | null>(null)
  const [isAdmin, setIsAdmin] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [params, setParams] = useSearchParams()
  const [query, setQuery] = useState('')
  const [adminOpen, setAdminOpen] = useState(false)
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set())

  const kind = (params.get('kind') as KindFilter) ?? 'all'
  const subject = params.get('subject') ?? ''

  const setParam = (key: string, value: string) => {
    const next = new URLSearchParams(params)
    if (value && value !== 'all') next.set(key, value)
    else next.delete(key)
    setParams(next, { replace: true })
  }

  const load = useCallback(() => {
    fetchLibrary()
      .then((d) => {
        setItems(d.items)
        setIsAdmin(d.isAdmin)
      })
      .catch(() => setError('Could not load the library.'))
  }, [])

  useEffect(load, [load])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return (items ?? []).filter(
      (i) =>
        (kind === 'all' || i.kind === kind) &&
        (!subject || i.subject === subject) &&
        (!q || i.title.toLowerCase().includes(q) || i.collection.toLowerCase().includes(q)),
    )
  }, [items, kind, subject, query])

  const groups = useMemo(() => {
    const map = new Map<string, LibraryItem[]>()
    for (const i of filtered) map.set(i.collection, [...(map.get(i.collection) ?? []), i])
    return [...map.entries()]
  }, [filtered])

  const continueWatching = useMemo(
    () =>
      (items ?? [])
        .filter((i) => i.kind === 'video' && i.progress && !i.progress.completed && i.progress.positionSeconds > 5)
        .sort((a, b) => (b.progress?.updatedAt ?? 0) - (a.progress?.updatedAt ?? 0))
        .slice(0, 6),
    [items],
  )

  const collections = useMemo(() => [...new Set((items ?? []).map((i) => i.collection))], [items])
  const subjectsInUse = useMemo(() => SUBJECTS.filter((s) => items?.some((i) => i.subject === s.value)), [items])
  const counts = useMemo(
    () => ({
      all: items?.length ?? 0,
      video: items?.filter((i) => i.kind === 'video').length ?? 0,
      document: items?.filter((i) => i.kind === 'document').length ?? 0,
    }),
    [items],
  )

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      {/* header */}
      <div className="flex flex-col sm:flex-row sm:items-end gap-3">
        <div className="flex-1">
          <h1 className="text-xl sm:text-2xl font-bold text-(--color-text-primary)">Library</h1>
          <p className="text-sm text-(--color-text-secondary) mt-0.5">Video lectures and notes, all in one place.</p>
        </div>
        {isAdmin && (
          <button
            onClick={() => setAdminOpen(true)}
            className="flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-(--color-accent) text-white text-sm font-semibold hover:opacity-90 transition-opacity"
          >
            <IconSettings size={16} /> Manage library
          </button>
        )}
      </div>

      {/* toolbar */}
      <div className="flex flex-col md:flex-row gap-2.5">
        <div className="relative flex-1">
          <IconSearch size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-(--color-text-secondary)" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search lectures and notes…"
            className="w-full pl-9 pr-9 py-2.5 rounded-xl border border-(--color-border) bg-(--color-surface) text-sm focus:outline-none focus:border-(--color-accent)/60 focus:ring-2 focus:ring-(--color-accent)/15"
          />
          {query && (
            <button
              onClick={() => setQuery('')}
              aria-label="Clear search"
              className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded-md text-(--color-text-secondary) hover:text-(--color-text-primary)"
            >
              <IconX size={14} />
            </button>
          )}
        </div>
        <div className="flex gap-2 overflow-x-auto -mx-4 px-4 md:mx-0 md:px-0 pb-0.5">
          <div className="flex p-1 rounded-xl bg-(--color-surface) border border-(--color-border) shrink-0">
            {(['all', 'video', 'document'] as const).map((k) => (
              <button
                key={k}
                onClick={() => setParam('kind', k)}
                className={`px-3 py-1.5 rounded-lg text-xs sm:text-sm font-medium whitespace-nowrap transition-colors ${
                  kind === k
                    ? 'bg-(--color-accent)/10 text-(--color-accent)'
                    : 'text-(--color-text-secondary) hover:text-(--color-text-primary)'
                }`}
              >
                {k === 'all' ? 'All' : k === 'video' ? 'Videos' : 'Notes'}
                <span className="ml-1.5 text-[10px] opacity-70 tabular-nums">{counts[k]}</span>
              </button>
            ))}
          </div>
          {subjectsInUse.length > 0 && (
            <select
              value={subject}
              onChange={(e) => setParam('subject', e.target.value)}
              aria-label="Subject"
              className="shrink-0 px-3 py-2 rounded-xl border border-(--color-border) bg-(--color-surface) text-sm"
            >
              <option value="">All subjects</option>
              {subjectsInUse.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      {error && <p className="text-sm text-red-500">{error}</p>}

      {items === null && !error ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {Array.from({ length: 8 }, (_, i) => (
            <div key={i} className="rounded-2xl border border-(--color-border) bg-(--color-surface) overflow-hidden animate-pulse">
              <div className="aspect-video bg-(--color-bg)" />
              <div className="p-3 space-y-2">
                <div className="h-4 w-3/4 rounded bg-(--color-bg)" />
                <div className="h-3 w-1/3 rounded bg-(--color-bg)" />
              </div>
            </div>
          ))}
        </div>
      ) : items && items.length === 0 ? (
        <EmptyLibrary isAdmin={isAdmin} onManage={() => setAdminOpen(true)} />
      ) : (
        <>
          {continueWatching.length > 0 && !query && kind !== 'document' && (
            <section className="space-y-3">
              <h2 className="text-sm font-semibold text-(--color-text-primary)">Continue watching</h2>
              <div className="flex gap-3 overflow-x-auto -mx-4 px-4 md:mx-0 md:px-0 pb-1 snap-x">
                {continueWatching.map((i) => (
                  <div key={i.id} className="w-64 sm:w-72 shrink-0 snap-start">
                    <ItemCard item={i} index={null} />
                  </div>
                ))}
              </div>
            </section>
          )}

          {groups.length === 0 && (
            <p className="py-16 text-center text-sm text-(--color-text-secondary)">Nothing matches your filters.</p>
          )}

          {groups.map(([name, list]) => {
            const done = list.filter((i) => i.progress?.completed).length
            const isCollapsed = collapsed.has(name)
            return (
              <section key={name} className="space-y-3">
                <button
                  onClick={() =>
                    setCollapsed((s) => {
                      const n = new Set(s)
                      if (n.has(name)) n.delete(name)
                      else n.add(name)
                      return n
                    })
                  }
                  className="w-full flex items-center gap-3 text-left group"
                >
                  <div className="flex-1 min-w-0">
                    <h2 className="text-base font-semibold text-(--color-text-primary) truncate">{name}</h2>
                    <div className="flex items-center gap-2 mt-1">
                      <div className="w-24 sm:w-32 h-1.5 rounded-full bg-(--color-cell-empty) overflow-hidden">
                        <div
                          className="h-full rounded-full bg-emerald-500 transition-all duration-700"
                          style={{ width: `${(done / list.length) * 100}%` }}
                        />
                      </div>
                      <span className="text-xs text-(--color-text-secondary) tabular-nums">
                        {done}/{list.length} done
                      </span>
                    </div>
                  </div>
                  <IconChevronDown
                    size={18}
                    className={`shrink-0 text-(--color-text-secondary) transition-transform ${isCollapsed ? '-rotate-90' : ''}`}
                  />
                </button>
                {!isCollapsed && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3 sm:gap-4">
                    {list.map((i, idx) => (
                      <motion.div
                        key={i.id}
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: Math.min(idx, 12) * 0.02 }}
                      >
                        <ItemCard item={i} index={idx + 1} />
                      </motion.div>
                    ))}
                  </div>
                )}
              </section>
            )
          })}
        </>
      )}

      {isAdmin && (
        <AdminPanel open={adminOpen} onClose={() => setAdminOpen(false)} collections={collections} onChanged={load} />
      )}
    </div>
  )
}

export function TypeIcon({ item, size = 28 }: { item: LibraryItem; size?: number }) {
  const key = typeKey(item)
  if (key === 'youtube') return <IconBrandYoutubeFilled size={size} />
  if (key === 'pdf') return <IconFileTypePdf size={size} stroke={1.5} />
  if (key === 'md' || key === 'markdown') return <IconMarkdown size={size} stroke={1.5} />
  if (key === 'docx') return <IconFileWord size={size} stroke={1.5} />
  if (key === 'txt') return <IconFileText size={size} stroke={1.5} />
  return <IconPlayerPlayFilled size={size} />
}

function ItemCard({ item, index }: { item: LibraryItem; index: number | null }) {
  const meta = TYPE_META[typeKey(item)]
  const pct = progressPercent(item.progress)
  const done = item.progress?.completed

  return (
    <Link
      to={`/library/${item.id}`}
      className="group block h-full rounded-2xl border border-(--color-border) bg-(--color-surface) overflow-hidden hover:border-(--color-accent)/40 hover:shadow-lg hover:shadow-black/5 transition-all"
    >
      <div className={`relative aspect-video overflow-hidden bg-linear-to-br ${meta.tint}`}>
        {item.thumbnailUrl ? (
          <img
            src={item.thumbnailUrl}
            alt=""
            loading="lazy"
            className="absolute inset-0 w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
          />
        ) : (
          <div className="absolute inset-0 flex items-center justify-center">
            {item.kind === 'video' ? (
              <span className="w-12 h-12 rounded-full bg-(--color-surface)/80 backdrop-blur flex items-center justify-center text-(--color-accent) shadow-lg group-hover:scale-110 transition-transform">
                <IconPlayerPlayFilled size={20} className="ml-0.5" />
              </span>
            ) : (
              <span className={`${meta.badge.split(' ')[1]} group-hover:scale-110 transition-transform`}>
                <TypeIcon item={item} size={44} />
              </span>
            )}
          </div>
        )}
        {index !== null && (
          <span className="absolute top-2 left-2 min-w-6 h-6 px-1.5 rounded-md bg-black/55 backdrop-blur text-white text-[11px] font-semibold flex items-center justify-center tabular-nums">
            {index}
          </span>
        )}
        {done && (
          <span className="absolute top-2 right-2 text-emerald-500 bg-white rounded-full">
            <IconCircleCheckFilled size={22} />
          </span>
        )}
        {item.kind === 'video' && item.progress?.durationSeconds ? (
          <span className="absolute bottom-2 right-2 px-1.5 py-0.5 rounded bg-black/70 text-white text-[10px] font-medium tabular-nums">
            {formatTime(item.progress.durationSeconds)}
          </span>
        ) : null}
        {pct > 0 && !done && (
          <div className="absolute inset-x-0 bottom-0 h-1 bg-black/30">
            <div className="h-full bg-(--color-accent)" style={{ width: `${pct}%` }} />
          </div>
        )}
      </div>
      <div className="p-3">
        <p className="text-sm font-medium text-(--color-text-primary) line-clamp-2 leading-snug group-hover:text-(--color-accent) transition-colors">
          {item.title}
        </p>
        <div className="flex items-center gap-1.5 mt-2 text-[11px] text-(--color-text-secondary)">
          <span className={`px-1.5 py-0.5 rounded font-semibold ${meta.badge}`}>{meta.label}</span>
          {item.sizeBytes ? <span className="tabular-nums">{formatBytes(item.sizeBytes)}</span> : null}
          {item.subject && <span className="truncate">· {subjectLabel(item.subject)}</span>}
        </div>
      </div>
    </Link>
  )
}

function EmptyLibrary({ isAdmin, onManage }: { isAdmin: boolean; onManage: () => void }) {
  return (
    <div className="flex flex-col items-center justify-center text-center py-20 gap-3">
      <span className="w-16 h-16 rounded-2xl bg-(--color-accent)/10 text-(--color-accent) flex items-center justify-center">
        <IconBooks size={30} />
      </span>
      <p className="text-base font-semibold text-(--color-text-primary)">The library is empty</p>
      <p className="text-sm text-(--color-text-secondary) max-w-sm">
        {isAdmin
          ? 'Upload videos and notes, add YouTube links, or import files already in your R2 bucket.'
          : 'Lectures and notes will show up here once they are added.'}
      </p>
      {isAdmin && (
        <button
          onClick={onManage}
          className="mt-2 px-4 py-2 rounded-xl bg-(--color-accent) text-white text-sm font-semibold hover:opacity-90"
        >
          Add content
        </button>
      )}
    </div>
  )
}
