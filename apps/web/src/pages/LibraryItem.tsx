import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import {
  IconArrowLeft,
  IconChevronLeft,
  IconChevronRight,
  IconCircleCheck,
  IconCircleCheckFilled,
  IconPencil,
  IconTrash,
  IconPlayerPlayFilled,
  IconX,
  IconLoader2,
} from '@tabler/icons-react'
import VideoPlayer from '../components/library/VideoPlayer'
import { TypeIcon } from '../components/library/TypeIcon'
import VideoNotesPanel from '../components/notes/VideoNotesPanel'
import { useFocusBreakWatch } from '../hooks/useFocusBreakWatch'
import {
  HONEST_WATCH_RATIO,
  celebrateProgress,
  confirmSkimmedComplete,
  noteUndone,
  warnSkimmedToEnd,
  warnSkippingAhead,
} from '../lib/celebrate'
import {
  SUBJECTS,
  TYPE_META,
  deleteItem,
  errorMessage,
  fetchLibrary,
  fetchLibraryItem,
  formatBytes,
  formatTime,
  progressPercent,
  saveProgress,
  subjectLabel,
  typeKey,
  updateItem,
  type LibraryItem,
} from '../lib/library'

// Heavy viewers load on demand so the rest of the app stays light.
const PdfViewer = lazy(() => import('../components/library/PdfViewer'))
const MarkdownViewer = lazy(() => import('../components/library/DocumentViewers').then((m) => ({ default: m.MarkdownViewer })))
const TextViewer = lazy(() => import('../components/library/DocumentViewers').then((m) => ({ default: m.TextViewer })))
const DocxViewer = lazy(() => import('../components/library/DocumentViewers').then((m) => ({ default: m.DocxViewer })))

export default function LibraryItemPage() {
  const { id = '' } = useParams<{ id: string }>()
  // ?t=<seconds>: opened from a note's timestamp
  const [params] = useSearchParams()
  const linkT = params.get('t') !== null ? Number(params.get('t')) : null
  const navigate = useNavigate()
  const [item, setItem] = useState<LibraryItem | null>(null)
  const [contentUrl, setContentUrl] = useState<string | null>(null)
  const [all, setAll] = useState<LibraryItem[]>([])
  const [isAdmin, setIsAdmin] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [editing, setEditing] = useState(false)
  // Focus mode counts a long pause as a break, same as the YouTube player
  const [playing, setPlaying] = useState<boolean | null>(null)
  useFocusBreakWatch(playing)
  const activeRef = useRef<HTMLAnchorElement>(null)
  const listRef = useRef<HTMLUListElement>(null)

  useEffect(() => {
    let cancelled = false
    setItem(null)
    setContentUrl(null)
    setError(null)
    fetchLibraryItem(id)
      .then((d) => {
        if (cancelled) return
        setItem(d.item)
        setContentUrl(d.contentUrl)
      })
      .catch((e) => !cancelled && setError(e?.response?.status === 404 ? 'This item no longer exists.' : 'Could not load this item.'))
    return () => {
      cancelled = true
    }
  }, [id])

  useEffect(() => {
    fetchLibrary()
      .then((d) => {
        setAll(d.items)
        setIsAdmin(d.isAdmin)
      })
      .catch(() => {})
  }, [])

  const playlist = useMemo(() => (item ? all.filter((i) => i.collection === item.collection) : []), [all, item])
  const idx = playlist.findIndex((i) => i.id === id)
  const prev = idx > 0 ? playlist[idx - 1] : null
  const next = idx >= 0 && idx < playlist.length - 1 ? playlist[idx + 1] : null

  // Keep the current item visible inside the playlist box only. scrollIntoView
  // would also scroll the page, which on phones (playlist below the viewer)
  // jumps away from the content.
  useEffect(() => {
    const row = activeRef.current
    const list = listRef.current
    if (!row || !list) return
    const top = row.offsetTop // the list is position:relative, so this is list-relative
    if (top < list.scrollTop || top + row.offsetHeight > list.scrollTop + list.clientHeight) {
      list.scrollTop = top - list.clientHeight / 2 + row.offsetHeight / 2
    }
  }, [idx])

  const refreshSource = useCallback(async () => {
    try {
      const d = await fetchLibraryItem(id)
      setContentUrl(d.contentUrl)
      return d.contentUrl
    } catch {
      return null
    }
  }, [id])

  // Latest list for before/after comparisons inside callbacks
  const allRef = useRef<LibraryItem[]>([])
  allRef.current = all
  const doneBtnRef = useRef<HTMLButtonElement>(null)

  const celebrateCompletion = useCallback((target: LibraryItem) => {
    const course = allRef.current.filter((i) => i.collection === target.collection)
    const doneBefore = course.filter((i) => i.progress?.completed && i.id !== target.id).length
    celebrateProgress({
      title: target.title,
      course: target.collection,
      doneBefore,
      doneAfter: doneBefore + 1,
      total: course.length,
      kind: target.kind === 'document' ? 'note' : 'video',
      from: doneBtnRef.current,
    })
  }, [])

  const onVideoProgress = useCallback(
    (position: number, duration: number, completed: boolean) => {
      const before = allRef.current.find((i) => i.id === id)
      if (completed && before && !before.progress?.completed) {
        celebrateCompletion(before)
        setItem((it) => it && { ...it, progress: { positionSeconds: position, durationSeconds: duration, completed: true } })
      }
      saveProgress(id, { positionSeconds: position, durationSeconds: duration, ...(completed ? { completed: true } : {}) }).catch(
        () => {},
      )
      setAll((list) =>
        list.map((i) =>
          i.id === id
            ? {
                ...i,
                progress: {
                  positionSeconds: position,
                  durationSeconds: duration,
                  completed: completed || !!i.progress?.completed,
                  updatedAt: Date.now(),
                },
              }
            : i,
        ),
      )
    },
    [id, celebrateCompletion],
  )

  const toggleDone = async (force = false) => {
    if (!item) return
    const completed = !item.progress?.completed
    // Ticking off a barely-watched lecture gets challenged first
    const duration = item.progress?.durationSeconds ?? 0
    const watched = Number(localStorage.getItem(`preparena_watch_${item.id}`)) || 0
    if (completed && !force && item.kind === 'video' && duration > 120 && watched < duration * HONEST_WATCH_RATIO) {
      confirmSkimmedComplete({ watchedSeconds: watched, durationSeconds: duration, onConfirm: () => void toggleDone(true) })
      return
    }
    if (completed) celebrateCompletion(item)
    else noteUndone(item.title)
    const progress = { positionSeconds: item.progress?.positionSeconds ?? 0, durationSeconds: item.progress?.durationSeconds ?? null, completed }
    setItem({ ...item, progress })
    setAll((list) => list.map((i) => (i.id === id ? { ...i, progress } : i)))
    await saveProgress(id, progress).catch(() => {})
  }

  if (error) {
    return (
      <div className="max-w-xl mx-auto text-center py-20 space-y-3">
        <p className="text-sm text-(--color-text-secondary)">{error}</p>
        <Link to="/learn" className="text-sm font-medium text-(--color-accent)">
          Back to Learn
        </Link>
      </div>
    )
  }

  const meta = item ? TYPE_META[typeKey(item)] : null
  const downloadUrl = contentUrl ? `${contentUrl}&dl=1` : ''
  const isDoc = item?.kind === 'document'

  return (
    <div className="max-w-7xl mx-auto">
      <div className="flex items-center gap-2 mb-3 text-sm min-w-0">
        <Link
          to="/learn"
          className="flex items-center gap-1 text-(--color-text-secondary) hover:text-(--color-text-primary) shrink-0"
        >
          <IconArrowLeft size={16} /> Learn
        </Link>
        {item && (
          <>
            <span className="text-(--color-text-secondary)/50">/</span>
            <span className="truncate text-(--color-text-secondary)">{item.collection}</span>
          </>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_340px] gap-5">
        {/* viewer + details */}
        <div className="min-w-0 space-y-4">
          <div className={isDoc ? 'h-[calc(100dvh-13rem)] min-h-[420px]' : ''}>
            {!item ? (
              <div className="aspect-video rounded-2xl bg-(--color-surface) border border-(--color-border) animate-pulse" />
            ) : item.source === 'youtube' && item.youtubeId ? (
              <YouTubeEmbed id={item.youtubeId} title={item.title} />
            ) : !contentUrl ? (
              <div className="aspect-video rounded-2xl bg-(--color-surface) border border-(--color-border) animate-pulse" />
            ) : item.kind === 'video' ? (
              <VideoPlayer
                key={item.id}
                src={contentUrl}
                title={item.title}
                startAt={linkT ?? (item.progress?.completed ? 0 : (item.progress?.positionSeconds ?? 0))}
                onProgress={onVideoProgress}
                onRefreshSource={refreshSource}
                onPlayingChange={setPlaying}
                watchKey={`preparena_watch_${item.id}`}
                onSkimmedEnd={() => warnSkimmedToEnd(item.title)}
                onSkipAhead={warnSkippingAhead}
                next={next ? { title: next.title, onGo: () => navigate(`/learn/item/${next.id}`) } : null}
              />
            ) : (
              <Suspense fallback={<ViewerFallback />}>
                {item.fileExt === 'pdf' && <PdfViewer url={contentUrl} downloadUrl={downloadUrl} title={item.title} />}
                {(item.fileExt === 'md' || item.fileExt === 'markdown') && (
                  <MarkdownViewer url={contentUrl} downloadUrl={downloadUrl} title={item.title} />
                )}
                {item.fileExt === 'txt' && <TextViewer url={contentUrl} downloadUrl={downloadUrl} title={item.title} />}
                {item.fileExt === 'docx' && <DocxViewer url={contentUrl} downloadUrl={downloadUrl} title={item.title} />}
              </Suspense>
            )}
          </div>

          {item && meta && (
            <div className="space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-start gap-3">
                <div className="flex-1 min-w-0">
                  <h1 className="text-lg sm:text-xl font-bold text-(--color-text-primary) leading-snug">{item.title}</h1>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 mt-1.5 text-xs text-(--color-text-secondary)">
                    <span className={`px-1.5 py-0.5 rounded font-semibold ${meta.badge}`}>{meta.label}</span>
                    {idx >= 0 && (
                      <span>
                        {idx + 1} of {playlist.length}
                      </span>
                    )}
                    {item.sizeBytes ? <span>· {formatBytes(item.sizeBytes)}</span> : null}
                    {item.subject && <span>· {subjectLabel(item.subject)}</span>}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    ref={doneBtnRef}
                    key={item.progress?.completed ? 'done' : 'todo'}
                    onClick={() => void toggleDone()}
                    className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-sm font-medium border transition-colors ${
                      item.progress?.completed
                        ? 'pa-pop border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 shadow-[0_0_18px_-4px_rgba(52,211,153,0.6)]'
                        : 'border-(--color-border) text-(--color-text-primary) hover:bg-(--color-surface)'
                    }`}
                  >
                    {item.progress?.completed ? <IconCircleCheckFilled size={16} /> : <IconCircleCheck size={16} />}
                    {item.progress?.completed ? 'Done' : 'Mark as done'}
                  </button>
                  {isAdmin && (
                    <button
                      onClick={() => setEditing(true)}
                      aria-label="Edit"
                      title="Edit"
                      className="p-2 rounded-xl border border-(--color-border) text-(--color-text-secondary) hover:text-(--color-text-primary) hover:bg-(--color-surface)"
                    >
                      <IconPencil size={16} />
                    </button>
                  )}
                </div>
              </div>

              <div className="flex gap-2">
                <NavButton item={prev} dir="prev" />
                <NavButton item={next} dir="next" />
              </div>

              <VideoNotesPanel
                key={item.id}
                ctx={{
                  source: 'r2',
                  videoKey: item.id,
                  containerId: item.collection,
                  containerTitle: item.collection,
                  videoTitle: item.title,
                }}
                getCurrentTime={
                  item.kind === 'video' ? () => document.querySelector<HTMLVideoElement>('video')?.currentTime ?? 0 : undefined
                }
                onTimestamp={
                  item.kind === 'video'
                    ? (t) => {
                        const v = document.querySelector<HTMLVideoElement>('video')
                        if (!v) return
                        v.currentTime = t
                        void v.play().catch(() => {})
                        v.scrollIntoView({ behavior: 'smooth', block: 'center' })
                      }
                    : undefined
                }
              />

              {item.description && (
                <p className="text-sm text-(--color-text-secondary) whitespace-pre-line leading-relaxed p-4 rounded-2xl bg-(--color-surface) border border-(--color-border)">
                  {item.description}
                </p>
              )}
            </div>
          )}
        </div>

        {/* playlist */}
        <aside className="lg:sticky lg:top-0 lg:self-start rounded-2xl border border-(--color-border) bg-(--color-surface) overflow-hidden">
          <div className="px-4 py-3 border-b border-(--color-border)">
            <p className="text-sm font-semibold text-(--color-text-primary) truncate">{item?.collection ?? ' '}</p>
            <p className="text-xs text-(--color-text-secondary) mt-0.5">
              {playlist.filter((i) => i.progress?.completed).length} of {playlist.length} done
            </p>
          </div>
          <ul ref={listRef} className="relative max-h-[420px] lg:max-h-[calc(100dvh-12rem)] overflow-y-auto py-1">
            {playlist.map((p, i) => {
              const active = p.id === id
              const pct = progressPercent(p.progress)
              return (
                <li key={p.id}>
                  <Link
                    ref={active ? activeRef : undefined}
                    to={`/learn/item/${p.id}`}
                    className={`flex items-center gap-3 px-3 py-2.5 transition-colors ${
                      active ? 'bg-(--color-accent)/10' : 'hover:bg-(--color-bg)'
                    }`}
                  >
                    <span className="w-6 shrink-0 text-center text-xs tabular-nums text-(--color-text-secondary)">
                      {active ? <IconPlayerPlayFilled size={12} className="mx-auto text-(--color-accent)" /> : i + 1}
                    </span>
                    <div className="flex-1 min-w-0">
                      <p
                        className={`text-sm leading-snug line-clamp-2 ${
                          active ? 'text-(--color-accent) font-medium' : 'text-(--color-text-primary)'
                        }`}
                      >
                        {p.title}
                      </p>
                      <div className="flex items-center gap-1.5 mt-1 text-[11px] text-(--color-text-secondary)">
                        <span className="opacity-80">
                          <TypeIcon item={p} size={12} />
                        </span>
                        {p.progress?.durationSeconds ? (
                          <span className="tabular-nums">{formatTime(p.progress.durationSeconds)}</span>
                        ) : (
                          <span>
                            {TYPE_META[typeKey(p)].label}
                            {p.sizeBytes ? ` · ${formatBytes(p.sizeBytes)}` : ''}
                          </span>
                        )}
                        {pct > 0 && !p.progress?.completed && (
                          <span className="flex-1 max-w-16 h-1 rounded-full bg-(--color-cell-empty) overflow-hidden">
                            <span className="block h-full bg-(--color-accent)" style={{ width: `${pct}%` }} />
                          </span>
                        )}
                      </div>
                    </div>
                    {p.progress?.completed && <IconCircleCheckFilled size={16} className="shrink-0 text-emerald-500" />}
                  </Link>
                </li>
              )
            })}
          </ul>
        </aside>
      </div>

      {item && isAdmin && (
        <EditDialog
          open={editing}
          item={item}
          collections={[...new Set(all.map((i) => i.collection))]}
          onClose={() => setEditing(false)}
          onSaved={(updated) => {
            setItem({ ...item, ...updated })
            setAll((list) => list.map((i) => (i.id === updated.id ? { ...i, ...updated } : i)))
          }}
          onDeleted={() => navigate('/learn', { replace: true })}
        />
      )}
    </div>
  )
}

function YouTubeEmbed({ id, title }: { id: string; title: string }) {
  return (
    <div className="relative aspect-video rounded-2xl overflow-hidden bg-black">
      <iframe
        src={`https://www.youtube-nocookie.com/embed/${id}?rel=0&modestbranding=1`}
        title={title}
        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
        allowFullScreen
        referrerPolicy="strict-origin-when-cross-origin"
        className="absolute inset-0 w-full h-full"
      />
    </div>
  )
}

function NavButton({ item, dir }: { item: LibraryItem | null; dir: 'prev' | 'next' }) {
  const base = 'flex-1 min-w-0 flex items-center gap-2 px-3 py-2.5 rounded-xl border border-(--color-border) text-left'
  if (!item) return <div className={`${base} opacity-40 text-xs text-(--color-text-secondary)`}>{dir === 'prev' ? 'First item' : 'Last item'}</div>
  return (
    <Link
      to={`/learn/item/${item.id}`}
      className={`${base} hover:bg-(--color-surface) hover:border-(--color-accent)/40 transition-colors ${dir === 'next' ? 'flex-row-reverse text-right' : ''}`}
    >
      {dir === 'prev' ? (
        <IconChevronLeft size={16} className="shrink-0 text-(--color-text-secondary)" />
      ) : (
        <IconChevronRight size={16} className="shrink-0 text-(--color-text-secondary)" />
      )}
      <span className="min-w-0">
        <span className="block text-[10px] uppercase tracking-wider text-(--color-text-secondary)">
          {dir === 'prev' ? 'Previous' : 'Next'}
        </span>
        <span className="block text-sm font-medium text-(--color-text-primary) truncate">{item.title}</span>
      </span>
    </Link>
  )
}

function ViewerFallback() {
  return (
    <div className="h-full flex items-center justify-center rounded-2xl border border-(--color-border) bg-(--color-surface)">
      <div className="w-8 h-8 border-2 border-(--color-accent) border-t-transparent rounded-full animate-spin" />
    </div>
  )
}

// ─── Admin: edit / delete ─────────────────────────────────────────────────────

function EditDialog({
  open,
  item,
  collections,
  onClose,
  onSaved,
  onDeleted,
}: {
  open: boolean
  item: LibraryItem
  collections: string[]
  onClose: () => void
  onSaved: (item: LibraryItem) => void
  onDeleted: () => void
}) {
  const [title, setTitle] = useState(item.title)
  const [collection, setCollection] = useState(item.collection)
  const [subject, setSubject] = useState(item.subject ?? '')
  const [description, setDescription] = useState(item.description ?? '')
  const [position, setPosition] = useState(String(item.position))
  const [deleteFile, setDeleteFile] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setTitle(item.title)
    setCollection(item.collection)
    setSubject(item.subject ?? '')
    setDescription(item.description ?? '')
    setPosition(String(item.position))
    setConfirmDelete(false)
    setDeleteFile(false)
    setErr(null)
  }, [open, item])

  const input =
    'w-full px-3 py-2 rounded-xl border border-(--color-border) bg-(--color-bg) text-sm focus:outline-none focus:border-(--color-accent)/60'
  const label = 'block text-xs font-medium text-(--color-text-secondary) mb-1'

  const save = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setErr(null)
    try {
      const updated = await updateItem(item.id, {
        title,
        collection,
        subject,
        description,
        position: Number.parseInt(position, 10) || 0,
      })
      onSaved(updated)
      onClose()
    } catch (e2) {
      setErr(errorMessage(e2))
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    setBusy(true)
    try {
      await deleteItem(item.id, deleteFile)
      onDeleted()
    } catch (e2) {
      setErr(errorMessage(e2))
      setBusy(false)
    }
  }

  return createPortal(
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4">
          <motion.div
            className="absolute inset-0 bg-black/50 backdrop-blur-sm"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => !busy && onClose()}
          />
          <motion.form
            onSubmit={save}
            initial={{ opacity: 0, y: 40 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 40 }}
            transition={{ type: 'spring', damping: 30, stiffness: 320 }}
            className="relative w-full sm:max-w-lg max-h-[92dvh] overflow-y-auto bg-(--color-surface) border border-(--color-border) rounded-t-3xl sm:rounded-3xl p-5 space-y-3 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-(--color-text-primary)">Edit item</h2>
              <button type="button" onClick={onClose} aria-label="Close" className="p-2 rounded-xl hover:bg-(--color-bg) text-(--color-text-secondary)">
                <IconX size={18} />
              </button>
            </div>
            <div>
              <label className={label} htmlFor="ed-title">Title</label>
              <input id="ed-title" value={title} onChange={(e) => setTitle(e.target.value)} className={input} required />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-[1fr_96px] gap-3">
              <div>
                <label className={label} htmlFor="ed-collection">Collection</label>
                <input id="ed-collection" list="ed-collections" value={collection} onChange={(e) => setCollection(e.target.value)} className={input} />
                <datalist id="ed-collections">
                  {collections.map((c) => <option key={c} value={c} />)}
                </datalist>
              </div>
              <div>
                <label className={label} htmlFor="ed-pos">Order</label>
                <input id="ed-pos" type="number" value={position} onChange={(e) => setPosition(e.target.value)} className={input} />
              </div>
            </div>
            <div>
              <label className={label} htmlFor="ed-subject">Subject</label>
              <select id="ed-subject" value={subject} onChange={(e) => setSubject(e.target.value)} className={input}>
                <option value="">None</option>
                {SUBJECTS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
              </select>
            </div>
            <div>
              <label className={label} htmlFor="ed-desc">Description</label>
              <textarea id="ed-desc" rows={3} value={description} onChange={(e) => setDescription(e.target.value)} className={`${input} resize-y`} />
            </div>
            {item.r2Key && (
              <p className="text-[11px] text-(--color-text-secondary) break-all">
                R2: <span className="font-mono">{item.bucket}/{item.r2Key}</span>
              </p>
            )}
            {err && <p className="text-xs text-red-500">{err}</p>}

            <div className="flex flex-col-reverse sm:flex-row sm:items-center gap-2 pt-2">
              {!confirmDelete ? (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-sm font-medium text-red-500 hover:bg-red-500/10"
                >
                  <IconTrash size={15} /> Delete
                </button>
              ) : (
                <div className="flex-1 p-3 rounded-xl bg-red-500/10 space-y-2">
                  <p className="text-xs text-red-500 font-medium">Remove this item from the library?</p>
                  {item.source === 'r2' && (
                    <label className="flex items-center gap-2 text-xs text-(--color-text-primary)">
                      <input type="checkbox" checked={deleteFile} onChange={(e) => setDeleteFile(e.target.checked)} className="accent-red-500" />
                      Also delete the file from R2 (frees storage, cannot be undone)
                    </label>
                  )}
                  <div className="flex gap-2">
                    <button type="button" onClick={() => setConfirmDelete(false)} className="px-3 py-1.5 rounded-lg text-xs font-medium hover:bg-(--color-surface)">
                      Keep
                    </button>
                    <button type="button" onClick={remove} disabled={busy} className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-red-500 text-white disabled:opacity-50">
                      Delete
                    </button>
                  </div>
                </div>
              )}
              <div className="flex-1" />
              {!confirmDelete && (
                <button
                  type="submit"
                  disabled={busy}
                  className="flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-(--color-accent) text-white text-sm font-semibold hover:opacity-90 disabled:opacity-50"
                >
                  {busy && <IconLoader2 size={15} className="animate-spin" />}
                  Save
                </button>
              )}
            </div>
          </motion.form>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  )
}
