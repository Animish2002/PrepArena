import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion } from 'motion/react'
import {
  IconX,
  IconUpload,
  IconBrandYoutube,
  IconFolderDown,
  IconCloudUpload,
  IconCheck,
  IconAlertCircle,
  IconLoader2,
  IconFile,
  IconTrash,
} from '@tabler/icons-react'
import StorageMeter from './StorageMeter'
import {
  ACCEPT_ATTR,
  SUBJECTS,
  addYouTube,
  errorMessage,
  extOfName,
  fetchBucketObjects,
  fetchBuckets,
  fetchStorageUsage,
  formatBytes,
  importObjects,
  uploadFile,
  type BucketInfo,
  type BucketObject,
  type StorageUsage,
} from '../../lib/library'

type Tab = 'upload' | 'youtube' | 'import'

interface AdminPanelProps {
  open: boolean
  onClose: () => void
  /** existing collection names, for suggestions */
  collections: string[]
  onChanged: () => void
  initialTab?: Tab
}

const inputCls =
  'w-full px-3 py-2 rounded-xl border border-(--color-border) bg-(--color-bg) text-sm text-(--color-text-primary) placeholder:text-(--color-text-secondary)/70 focus:outline-none focus:border-(--color-accent)/60 focus:ring-2 focus:ring-(--color-accent)/15'
const labelCls = 'block text-xs font-medium text-(--color-text-secondary) mb-1'
const primaryBtn =
  'flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-(--color-accent) text-white text-sm font-semibold hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed transition-opacity'

export default function AdminPanel({ open, onClose, collections, onChanged, initialTab = 'upload' }: AdminPanelProps) {
  const [tab, setTab] = useState<Tab>(initialTab)
  const [usage, setUsage] = useState<StorageUsage | null>(null)
  const [usageLoading, setUsageLoading] = useState(false)
  const [buckets, setBuckets] = useState<BucketInfo[]>([])
  const busyRef = useRef(false)

  const loadUsage = useCallback(async (refresh = false) => {
    setUsageLoading(true)
    try {
      setUsage(await fetchStorageUsage(refresh))
    } catch {
      // meter stays in its skeleton state
    } finally {
      setUsageLoading(false)
    }
  }, [])

  useEffect(() => {
    if (!open) return
    setTab(initialTab)
    loadUsage()
    fetchBuckets()
      .then((d) => setBuckets(d.buckets))
      .catch(() => {})
  }, [open, initialTab, loadUsage])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !busyRef.current && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  const tabs: { id: Tab; label: string; icon: typeof IconUpload }[] = [
    { id: 'upload', label: 'Upload', icon: IconUpload },
    { id: 'youtube', label: 'YouTube', icon: IconBrandYoutube },
    { id: 'import', label: 'From bucket', icon: IconFolderDown },
  ]

  return createPortal(
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4">
          <motion.div
            className="absolute inset-0 bg-black/50 backdrop-blur-sm"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => !busyRef.current && onClose()}
          />
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label="Manage library"
            initial={{ opacity: 0, y: 40 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 40 }}
            transition={{ type: 'spring', damping: 30, stiffness: 320 }}
            className="relative w-full sm:max-w-2xl max-h-[92dvh] flex flex-col bg-(--color-surface) border border-(--color-border) rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden"
          >
            <div className="flex items-center justify-between px-5 pt-4 pb-3">
              <div>
                <h2 className="text-base font-bold text-(--color-text-primary)">Manage library</h2>
                <p className="text-xs text-(--color-text-secondary)">Videos and notes are stored in Cloudflare R2</p>
              </div>
              <button
                onClick={onClose}
                aria-label="Close"
                className="p-2 rounded-xl text-(--color-text-secondary) hover:bg-(--color-bg) hover:text-(--color-text-primary)"
              >
                <IconX size={18} />
              </button>
            </div>

            <div className="px-5">
              <div className="flex p-1 rounded-xl bg-(--color-bg) border border-(--color-border)">
                {tabs.map(({ id, label, icon: Icon }) => (
                  <button
                    key={id}
                    onClick={() => setTab(id)}
                    className={`relative flex-1 flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-xs sm:text-sm font-medium transition-colors ${
                      tab === id ? 'text-(--color-text-primary)' : 'text-(--color-text-secondary) hover:text-(--color-text-primary)'
                    }`}
                  >
                    {tab === id && (
                      <motion.span
                        layoutId="admin-tab"
                        className="absolute inset-0 rounded-lg bg-(--color-surface) shadow-sm border border-(--color-border)"
                        transition={{ type: 'spring', damping: 30, stiffness: 400 }}
                      />
                    )}
                    <Icon size={15} className="relative" />
                    <span className="relative">{label}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
              {tab !== 'youtube' && (
                <StorageMeter usage={usage} loading={usageLoading} onRefresh={() => loadUsage(true)} />
              )}
              {tab === 'upload' && (
                <UploadTab
                  buckets={buckets}
                  collections={collections}
                  usage={usage}
                  busyRef={busyRef}
                  onUploaded={() => {
                    onChanged()
                    loadUsage(true)
                  }}
                />
              )}
              {tab === 'youtube' && <YouTubeTab collections={collections} onAdded={onChanged} />}
              {tab === 'import' && <ImportTab buckets={buckets} collections={collections} onImported={onChanged} />}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  )
}

// ─── Shared fields ────────────────────────────────────────────────────────────

function CollectionField({
  value,
  onChange,
  collections,
  placeholder,
  id,
}: {
  value: string
  onChange: (v: string) => void
  collections: string[]
  placeholder: string
  id: string
}) {
  return (
    <div>
      <label className={labelCls} htmlFor={id}>
        Collection / playlist
      </label>
      <input
        id={id}
        list={`${id}-list`}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className={inputCls}
      />
      <datalist id={`${id}-list`}>
        {collections.map((c) => (
          <option key={c} value={c} />
        ))}
      </datalist>
    </div>
  )
}

function SubjectField({ value, onChange, id }: { value: string; onChange: (v: string) => void; id: string }) {
  return (
    <div>
      <label className={labelCls} htmlFor={id}>
        Subject (optional)
      </label>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)} className={inputCls}>
        <option value="">None</option>
        {SUBJECTS.map((s) => (
          <option key={s.value} value={s.value}>
            {s.label}
          </option>
        ))}
      </select>
    </div>
  )
}

// ─── Upload ───────────────────────────────────────────────────────────────────

interface QueueItem {
  id: string
  file: File
  status: 'queued' | 'uploading' | 'done' | 'error' | 'cancelled'
  progress: number
  error?: string
}

function UploadTab({
  buckets,
  collections,
  usage,
  busyRef,
  onUploaded,
}: {
  buckets: BucketInfo[]
  collections: string[]
  usage: StorageUsage | null
  busyRef: React.MutableRefObject<boolean>
  onUploaded: () => void
}) {
  const [bucket, setBucket] = useState('media')
  const [folder, setFolder] = useState('')
  const [folders, setFolders] = useState<string[]>([])
  const [collection, setCollection] = useState('')
  const [subject, setSubject] = useState('')
  const [queue, setQueue] = useState<QueueItem[]>([])
  const [running, setRunning] = useState(false)
  const [dragging, setDragging] = useState(false)
  const abortRef = useRef<AbortController | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    fetchBucketObjects(bucket)
      .then((d) => setFolders(d.folders))
      .catch(() => setFolders([]))
  }, [bucket])

  const pending = queue.filter((q) => q.status === 'queued')
  const pendingBytes = pending.reduce((s, q) => s + q.file.size, 0)
  const overQuota = usage ? pendingBytes > usage.availableBytes : false

  const addFiles = (files: FileList | File[]) => {
    const list = [...files]
    setQueue((q) => [
      ...q.filter((i) => i.status !== 'done'),
      ...list.map((file) => ({
        id: `${file.name}-${file.size}-${Math.random().toString(36).slice(2)}`,
        file,
        status: extOfName(file.name) ? ('queued' as const) : ('error' as const),
        progress: 0,
        error: extOfName(file.name) ? undefined : 'Unsupported type: use MP4, WebM, PDF, MD, TXT or DOCX',
      })),
    ])
  }

  const patch = (id: string, p: Partial<QueueItem>) => setQueue((q) => q.map((i) => (i.id === id ? { ...i, ...p } : i)))

  const start = async () => {
    setRunning(true)
    busyRef.current = true
    let uploadedAny = false
    for (const item of queue.filter((q) => q.status === 'queued')) {
      const ctrl = new AbortController()
      abortRef.current = ctrl
      patch(item.id, { status: 'uploading', progress: 0 })
      try {
        await uploadFile(
          item.file,
          {
            bucket,
            folder: folder.trim(),
            // a single file keeps the collection; several share it too
            collection: collection.trim() || undefined,
            subject: subject || undefined,
          },
          (progress) => patch(item.id, { progress }),
          ctrl.signal,
        )
        patch(item.id, { status: 'done', progress: 1 })
        uploadedAny = true
      } catch (err) {
        if (ctrl.signal.aborted) {
          patch(item.id, { status: 'cancelled' })
          break
        }
        patch(item.id, { status: 'error', error: errorMessage(err, 'Upload failed') })
      }
    }
    abortRef.current = null
    busyRef.current = false
    setRunning(false)
    if (uploadedAny) onUploaded()
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className={labelCls} htmlFor="up-bucket">
            Bucket
          </label>
          <select id="up-bucket" value={bucket} onChange={(e) => setBucket(e.target.value)} className={inputCls} disabled={running}>
            {(buckets.length ? buckets : [{ id: 'media', name: 'system-design-arpit-bhayani', label: 'System Design' }]).map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className={labelCls} htmlFor="up-folder">
            Folder (created if new)
          </label>
          <input
            id="up-folder"
            list="up-folder-list"
            value={folder}
            onChange={(e) => setFolder(e.target.value)}
            placeholder="e.g. My Notes/Week 1"
            className={inputCls}
            disabled={running}
          />
          <datalist id="up-folder-list">
            {folders.map((f) => (
              <option key={f} value={f} />
            ))}
          </datalist>
        </div>
        <CollectionField
          id="up-collection"
          value={collection}
          onChange={setCollection}
          collections={collections}
          placeholder={folder.trim() || 'Defaults to the folder name'}
        />
        <SubjectField id="up-subject" value={subject} onChange={setSubject} />
      </div>

      {/* drop zone */}
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        onDragOver={(e) => {
          e.preventDefault()
          setDragging(true)
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault()
          setDragging(false)
          if (e.dataTransfer.files.length) addFiles(e.dataTransfer.files)
        }}
        disabled={running}
        className={`w-full flex flex-col items-center justify-center gap-2 py-7 px-4 rounded-2xl border-2 border-dashed transition-colors ${
          dragging
            ? 'border-(--color-accent) bg-(--color-accent)/5'
            : 'border-(--color-border) hover:border-(--color-accent)/50 hover:bg-(--color-bg)'
        }`}
      >
        <IconCloudUpload size={30} className="text-(--color-accent)" />
        <span className="text-sm font-medium text-(--color-text-primary)">
          <span className="hidden sm:inline">Drop files here or </span>
          <span className="text-(--color-accent)">browse</span>
        </span>
        <span className="text-[11px] text-(--color-text-secondary)">MP4 · WebM · PDF · Markdown · TXT · Word (.docx)</span>
      </button>
      <input
        ref={inputRef}
        type="file"
        multiple
        accept={ACCEPT_ATTR}
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) addFiles(e.target.files)
          e.target.value = ''
        }}
      />

      {queue.length > 0 && (
        <ul className="space-y-2">
          {queue.map((q) => (
            <li key={q.id} className="p-3 rounded-xl border border-(--color-border) bg-(--color-bg)">
              <div className="flex items-center gap-2.5">
                <StatusIcon status={q.status} />
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-(--color-text-primary) truncate">{q.file.name}</p>
                  <p className={`text-[11px] ${q.status === 'error' ? 'text-red-500' : 'text-(--color-text-secondary)'}`}>
                    {q.status === 'error'
                      ? q.error
                      : q.status === 'uploading'
                        ? `${formatBytes(q.file.size * q.progress)} of ${formatBytes(q.file.size)} · ${Math.floor(q.progress * 100)}%`
                        : `${formatBytes(q.file.size)}${q.status === 'cancelled' ? ' · cancelled' : q.status === 'done' ? ' · uploaded' : ''}`}
                  </p>
                </div>
                {!running && q.status !== 'uploading' && (
                  <button
                    onClick={() => setQueue((list) => list.filter((i) => i.id !== q.id))}
                    aria-label="Remove"
                    className="p-1.5 rounded-lg text-(--color-text-secondary) hover:text-red-500 hover:bg-(--color-surface)"
                  >
                    <IconTrash size={14} />
                  </button>
                )}
              </div>
              {q.status === 'uploading' && (
                <div className="mt-2 h-1.5 rounded-full bg-(--color-cell-empty) overflow-hidden">
                  <div
                    className="h-full bg-(--color-accent) transition-[width] duration-300"
                    style={{ width: `${q.progress * 100}%` }}
                  />
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      {overQuota && !running && (
        <div className="flex gap-2 p-3 rounded-xl bg-red-500/10 text-red-500 text-xs">
          <IconAlertCircle size={15} className="shrink-0" />
          These files ({formatBytes(pendingBytes)}) need more than the {formatBytes(usage?.availableBytes ?? 0)} left under
          the free-tier limit. Remove some files first.
        </div>
      )}

      <div className="flex gap-2 justify-end">
        {running ? (
          <button
            onClick={() => abortRef.current?.abort()}
            className="px-4 py-2 rounded-xl border border-(--color-border) text-sm font-medium text-(--color-text-primary) hover:bg-(--color-bg)"
          >
            Cancel
          </button>
        ) : null}
        <button onClick={start} disabled={running || pending.length === 0 || overQuota} className={primaryBtn}>
          {running ? <IconLoader2 size={15} className="animate-spin" /> : <IconUpload size={15} />}
          {running ? 'Uploading…' : `Upload ${pending.length || ''} file${pending.length === 1 ? '' : 's'}`}
        </button>
      </div>
    </div>
  )
}

function StatusIcon({ status }: { status: QueueItem['status'] }) {
  const base = 'w-8 h-8 shrink-0 rounded-lg flex items-center justify-center'
  if (status === 'done') return <span className={`${base} bg-emerald-500/10 text-emerald-500`}><IconCheck size={16} /></span>
  if (status === 'error') return <span className={`${base} bg-red-500/10 text-red-500`}><IconAlertCircle size={16} /></span>
  if (status === 'uploading')
    return <span className={`${base} bg-(--color-accent)/10 text-(--color-accent)`}><IconLoader2 size={16} className="animate-spin" /></span>
  return <span className={`${base} bg-(--color-surface) text-(--color-text-secondary)`}><IconFile size={16} /></span>
}

// ─── YouTube ──────────────────────────────────────────────────────────────────

function YouTubeTab({ collections, onAdded }: { collections: string[]; onAdded: () => void }) {
  const [url, setUrl] = useState('')
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [collection, setCollection] = useState('')
  const [subject, setSubject] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)

  const videoId = useMemo(() => {
    const m = /(?:youtu\.be\/|v=|\/embed\/|\/shorts\/|\/live\/)([\w-]{11})/.exec(url) ?? /^([\w-]{11})$/.exec(url.trim())
    return m?.[1] ?? null
  }, [url])

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setMsg(null)
    try {
      const item = await addYouTube({
        url,
        title: title || undefined,
        description: description || undefined,
        collection: collection || undefined,
        subject: subject || undefined,
      })
      setMsg({ ok: true, text: `Added “${item.title}”` })
      setUrl('')
      setTitle('')
      setDescription('')
      onAdded()
    } catch (err) {
      setMsg({ ok: false, text: errorMessage(err) })
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <div>
        <label className={labelCls} htmlFor="yt-url">
          YouTube link
        </label>
        <input
          id="yt-url"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="https://www.youtube.com/watch?v=…"
          className={inputCls}
          required
          autoFocus
        />
      </div>
      {videoId && (
        <div className="flex gap-3 items-center p-2 rounded-xl bg-(--color-bg) border border-(--color-border)">
          <img
            src={`https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`}
            alt=""
            className="w-28 aspect-video object-cover rounded-lg shrink-0"
          />
          <p className="text-xs text-(--color-text-secondary)">
            Video ID <span className="font-mono text-(--color-text-primary)">{videoId}</span>. Leave the title empty to use
            YouTube's.
          </p>
        </div>
      )}
      <div>
        <label className={labelCls} htmlFor="yt-title">
          Title (optional)
        </label>
        <input id="yt-title" value={title} onChange={(e) => setTitle(e.target.value)} className={inputCls} />
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <CollectionField id="yt-collection" value={collection} onChange={setCollection} collections={collections} placeholder="YouTube" />
        <SubjectField id="yt-subject" value={subject} onChange={setSubject} />
      </div>
      <div>
        <label className={labelCls} htmlFor="yt-desc">
          Notes (optional)
        </label>
        <textarea
          id="yt-desc"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          rows={3}
          className={`${inputCls} resize-y`}
        />
      </div>
      {msg && <p className={`text-xs ${msg.ok ? 'text-emerald-500' : 'text-red-500'}`}>{msg.text}</p>}
      <div className="flex justify-end">
        <button type="submit" disabled={busy || !url.trim()} className={primaryBtn}>
          {busy ? <IconLoader2 size={15} className="animate-spin" /> : <IconBrandYoutube size={15} />}
          Add video
        </button>
      </div>
    </form>
  )
}

// ─── Import from bucket ───────────────────────────────────────────────────────

function ImportTab({
  buckets,
  collections,
  onImported,
}: {
  buckets: BucketInfo[]
  collections: string[]
  onImported: () => void
}) {
  const [bucket, setBucket] = useState('media')
  const [objects, setObjects] = useState<BucketObject[] | null>(null)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [collection, setCollection] = useState('')
  const [subject, setSubject] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [showAll, setShowAll] = useState(false)

  const load = useCallback(() => {
    setObjects(null)
    fetchBucketObjects(bucket)
      .then((d) => {
        setObjects(d.objects)
        setSelected(new Set(d.objects.filter((o) => o.supported && !o.itemId).map((o) => o.key)))
      })
      .catch((e) => {
        setObjects([])
        setMsg({ ok: false, text: errorMessage(e) })
      })
  }, [bucket])

  useEffect(load, [load])

  const fresh = objects?.filter((o) => o.supported && !o.itemId) ?? []
  const visible = showAll ? (objects ?? []) : fresh
  const selectedBytes = (objects ?? []).filter((o) => selected.has(o.key)).reduce((s, o) => s + o.size, 0)

  const toggle = (key: string) =>
    setSelected((s) => {
      const n = new Set(s)
      if (n.has(key)) n.delete(key)
      else n.add(key)
      return n
    })

  const submit = async () => {
    setBusy(true)
    setMsg(null)
    try {
      const res = await importObjects({
        bucket,
        keys: [...selected],
        collection: collection || undefined,
        subject: subject || undefined,
      })
      setMsg({
        ok: true,
        text: `Imported ${res.imported} file${res.imported === 1 ? '' : 's'}${res.skipped.length ? `, skipped ${res.skipped.length}` : ''}.`,
      })
      onImported()
      load()
    } catch (err) {
      setMsg({ ok: false, text: errorMessage(err) })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-3">
      <p className="text-xs text-(--color-text-secondary)">
        Add files you uploaded straight to R2 (for example from the Cloudflare dashboard) to the library. Nothing is copied:
        they stream from where they are.
      </p>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div>
          <label className={labelCls} htmlFor="im-bucket">
            Bucket
          </label>
          <select id="im-bucket" value={bucket} onChange={(e) => setBucket(e.target.value)} className={inputCls}>
            {(buckets.length ? buckets : [{ id: 'media', name: 'system-design-arpit-bhayani', label: '' }]).map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        </div>
        <CollectionField
          id="im-collection"
          value={collection}
          onChange={setCollection}
          collections={collections}
          placeholder="Folder name, or the bucket's"
        />
        <SubjectField id="im-subject" value={subject} onChange={setSubject} />
      </div>

      <div className="rounded-2xl border border-(--color-border) overflow-hidden">
        <div className="flex items-center justify-between gap-2 px-3 py-2 bg-(--color-bg) border-b border-(--color-border) text-xs">
          <label className="flex items-center gap-2 font-medium text-(--color-text-primary)">
            <input
              type="checkbox"
              checked={fresh.length > 0 && fresh.every((o) => selected.has(o.key))}
              onChange={(e) => setSelected(e.target.checked ? new Set(fresh.map((o) => o.key)) : new Set())}
              className="accent-(--color-accent)"
            />
            {fresh.length} new file{fresh.length === 1 ? '' : 's'}
          </label>
          <button onClick={() => setShowAll((s) => !s)} className="text-(--color-accent) font-medium">
            {showAll ? 'Only new' : `Show all (${objects?.length ?? 0})`}
          </button>
        </div>
        <ul className="max-h-72 overflow-y-auto divide-y divide-(--color-border)">
          {objects === null ? (
            <li className="flex justify-center py-8">
              <IconLoader2 size={20} className="animate-spin text-(--color-accent)" />
            </li>
          ) : visible.length === 0 ? (
            <li className="py-8 text-center text-xs text-(--color-text-secondary)">
              {objects.length ? 'Everything in this bucket is already in the library.' : 'This bucket is empty.'}
            </li>
          ) : (
            visible.map((o) => (
              <li key={o.key}>
                <label
                  className={`flex items-center gap-2.5 px-3 py-2 text-xs ${
                    o.supported && !o.itemId ? 'cursor-pointer hover:bg-(--color-bg)' : 'opacity-50'
                  }`}
                >
                  <input
                    type="checkbox"
                    disabled={!o.supported || !!o.itemId}
                    checked={selected.has(o.key)}
                    onChange={() => toggle(o.key)}
                    className="accent-(--color-accent) shrink-0"
                  />
                  <span className="flex-1 min-w-0 truncate text-(--color-text-primary)">{o.key}</span>
                  <span className="shrink-0 text-(--color-text-secondary) tabular-nums">
                    {o.itemId ? 'in library' : !o.supported ? 'unsupported' : formatBytes(o.size)}
                  </span>
                </label>
              </li>
            ))
          )}
        </ul>
      </div>

      {msg && <p className={`text-xs ${msg.ok ? 'text-emerald-500' : 'text-red-500'}`}>{msg.text}</p>}
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs text-(--color-text-secondary)">
          {selected.size} selected · {formatBytes(selectedBytes)}
        </span>
        <button onClick={submit} disabled={busy || selected.size === 0} className={primaryBtn}>
          {busy ? <IconLoader2 size={15} className="animate-spin" /> : <IconFolderDown size={15} />}
          Add to library
        </button>
      </div>
    </div>
  )
}
