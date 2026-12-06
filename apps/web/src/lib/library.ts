import api from './api'

// ─── Types ────────────────────────────────────────────────────────────────────

export type LibraryKind = 'video' | 'document'
export type LibrarySource = 'youtube' | 'r2'
export type FileExt = 'mp4' | 'm4v' | 'webm' | 'pdf' | 'md' | 'markdown' | 'txt' | 'docx'

export interface LibraryProgress {
  positionSeconds: number
  durationSeconds: number | null
  completed: boolean
  updatedAt?: number | null
}

export interface LibraryItem {
  id: string
  title: string
  description: string | null
  collection: string
  subject: string | null
  kind: LibraryKind
  source: LibrarySource
  youtubeId: string | null
  fileExt: FileExt | null
  sizeBytes: number | null
  position: number
  createdAt: number | null
  thumbnailUrl: string | null
  progress: LibraryProgress | null
  // admin only
  bucket?: string | null
  r2Key?: string | null
}

export interface BucketUsage {
  id: string
  name: string
  label: string
  bytes: number
  objects: number
  source: 'live' | 'analytics'
}

export interface StorageUsage {
  usedBytes: number
  reservedBytes: number
  limitBytes: number
  reserveBytes: number
  safeLimitBytes: number
  availableBytes: number
  buckets: BucketUsage[]
  accountWide: boolean
  computedAt: number
}

export interface BucketObject {
  key: string
  size: number
  uploaded: number
  folder: string | null
  ext: FileExt | null
  kind: LibraryKind | null
  supported: boolean
  itemId: string | null
}

export interface BucketInfo {
  id: string
  name: string
  label: string
}

// ─── Constants ────────────────────────────────────────────────────────────────

export const SUBJECTS: { value: string; label: string }[] = [
  { value: 'dsa', label: 'DSA' },
  { value: 'sql', label: 'SQL' },
  { value: 'java', label: 'Java' },
  { value: 'oops', label: 'OOPs' },
  { value: 'spring-boot', label: 'Spring Boot' },
  { value: 'system-design', label: 'System Design' },
  { value: 'javascript', label: 'JavaScript' },
  { value: 'react', label: 'React' },
  { value: 'angular', label: 'Angular' },
  { value: 'rxjs', label: 'RxJS' },
]

export const subjectLabel = (v: string | null) => SUBJECTS.find((s) => s.value === v)?.label ?? v

export const ACCEPTED_EXTENSIONS = ['mp4', 'm4v', 'webm', 'pdf', 'md', 'markdown', 'txt', 'docx'] as const
export const ACCEPT_ATTR = ACCEPTED_EXTENSIONS.map((e) => `.${e}`).join(',')

export function extOfName(name: string): FileExt | null {
  const ext = /\.([a-z0-9]+)$/i.exec(name)?.[1]?.toLowerCase()
  return ext && (ACCEPTED_EXTENSIONS as readonly string[]).includes(ext) ? (ext as FileExt) : null
}

export const TYPE_META: Record<string, { label: string; badge: string; tint: string }> = {
  youtube: { label: 'YouTube', badge: 'bg-red-500/10 text-red-500', tint: 'from-red-500/20 to-red-500/5' },
  mp4: { label: 'Video', badge: 'bg-indigo-500/10 text-indigo-500', tint: 'from-indigo-500/25 to-violet-500/10' },
  m4v: { label: 'Video', badge: 'bg-indigo-500/10 text-indigo-500', tint: 'from-indigo-500/25 to-violet-500/10' },
  webm: { label: 'Video', badge: 'bg-indigo-500/10 text-indigo-500', tint: 'from-indigo-500/25 to-violet-500/10' },
  pdf: { label: 'PDF', badge: 'bg-rose-500/10 text-rose-500', tint: 'from-rose-500/20 to-orange-500/5' },
  md: { label: 'Markdown', badge: 'bg-emerald-500/10 text-emerald-500', tint: 'from-emerald-500/20 to-teal-500/5' },
  markdown: { label: 'Markdown', badge: 'bg-emerald-500/10 text-emerald-500', tint: 'from-emerald-500/20 to-teal-500/5' },
  txt: { label: 'Text', badge: 'bg-zinc-500/10 text-zinc-500', tint: 'from-zinc-500/20 to-zinc-500/5' },
  docx: { label: 'Word', badge: 'bg-sky-500/10 text-sky-500', tint: 'from-sky-500/20 to-blue-500/5' },
}

export const typeKey = (item: Pick<LibraryItem, 'source' | 'fileExt'>) =>
  item.source === 'youtube' ? 'youtube' : (item.fileExt ?? 'txt')

// ─── Formatting ───────────────────────────────────────────────────────────────

export function formatBytes(bytes: number | null | undefined, digits = 1): string {
  if (bytes == null) return '—'
  if (bytes < 1000) return `${bytes} B`
  const units = ['KB', 'MB', 'GB', 'TB']
  let v = bytes / 1000
  let i = 0
  while (v >= 1000 && i < units.length - 1) {
    v /= 1000
    i++
  }
  return `${v.toFixed(v >= 100 ? 0 : digits)} ${units[i]}`
}

export function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00'
  const s = Math.floor(seconds % 60)
  const m = Math.floor((seconds / 60) % 60)
  const h = Math.floor(seconds / 3600)
  const ss = String(s).padStart(2, '0')
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`
}

export function progressPercent(p: LibraryProgress | null): number {
  if (!p) return 0
  if (p.completed) return 100
  if (!p.durationSeconds) return 0
  return Math.min(100, Math.round((p.positionSeconds / p.durationSeconds) * 100))
}

export function errorMessage(err: unknown, fallback = 'Something went wrong'): string {
  const e = err as { response?: { data?: { error?: string } }; message?: string }
  return e?.response?.data?.error ?? e?.message ?? fallback
}

// ─── API ──────────────────────────────────────────────────────────────────────

export async function fetchLibrary() {
  const { data } = await api.get<{ items: LibraryItem[]; isAdmin: boolean }>('/api/library')
  return data
}

export async function fetchLibraryItem(id: string) {
  const { data } = await api.get<{ item: LibraryItem; contentUrl: string | null; expiresAt: number | null }>(
    `/api/library/${id}`,
  )
  return data
}

export async function saveProgress(
  id: string,
  body: { positionSeconds: number; durationSeconds?: number | null; completed?: boolean },
) {
  await api.put(`/api/library/${id}/progress`, body)
}

export async function fetchStorageUsage(refresh = false) {
  const { data } = await api.get<{ usage: StorageUsage }>(`/api/library/admin/storage${refresh ? '?refresh=1' : ''}`)
  return data.usage
}

export async function fetchBuckets() {
  const { data } = await api.get<{ buckets: BucketInfo[]; partSize: number; allowedExtensions: string[] }>(
    '/api/library/admin/buckets',
  )
  return data
}

export async function fetchBucketObjects(bucket: string) {
  const { data } = await api.get<{ bucket: string; folders: string[]; objects: BucketObject[] }>(
    `/api/library/admin/objects?bucket=${encodeURIComponent(bucket)}`,
  )
  return data
}

export async function importObjects(body: { bucket: string; keys: string[]; collection?: string; subject?: string }) {
  const { data } = await api.post<{ imported: number; skipped: { key: string; reason: string }[] }>(
    '/api/library/admin/import',
    body,
  )
  return data
}

export async function addYouTube(body: {
  url: string
  title?: string
  description?: string
  collection?: string
  subject?: string
}) {
  const { data } = await api.post<{ item: LibraryItem }>('/api/library/youtube', body)
  return data.item
}

export async function updateItem(
  id: string,
  body: Partial<Pick<LibraryItem, 'title' | 'description' | 'collection' | 'subject' | 'position'>>,
) {
  const { data } = await api.put<{ item: LibraryItem }>(`/api/library/${id}`, body)
  return data.item
}

export async function deleteItem(id: string, deleteFile: boolean) {
  await api.delete(`/api/library/${id}${deleteFile ? '?deleteFile=1' : ''}`)
}

// ─── Chunked upload ───────────────────────────────────────────────────────────

export interface UploadMeta {
  bucket: string
  folder: string
  title?: string
  description?: string
  collection?: string
  subject?: string
}

const PARALLEL_PARTS = 3
const PART_RETRIES = 3

/**
 * Uploads a file to R2 in fixed-size parts through the API (multipart upload).
 * The server checks the free-tier quota before handing out an upload id.
 */
export async function uploadFile(
  file: File,
  meta: UploadMeta,
  onProgress: (fraction: number) => void,
  signal: AbortSignal,
): Promise<LibraryItem> {
  const { data: init } = await api.post<{ uploadId: string; key: string; partSize: number; totalParts: number }>(
    '/api/library/uploads',
    { ...meta, fileName: file.name, size: file.size },
    { signal },
  )

  const { uploadId, partSize, totalParts } = init
  const loaded = new Array<number>(totalParts).fill(0)
  const report = () => onProgress(loaded.reduce((a, b) => a + b, 0) / file.size)
  const parts: { partNumber: number; etag: string }[] = []

  let next = 1
  async function worker() {
    while (next <= totalParts) {
      const n = next++
      const blob = file.slice((n - 1) * partSize, Math.min(n * partSize, file.size))
      for (let attempt = 1; ; attempt++) {
        try {
          const { data } = await api.put<{ partNumber: number; etag: string }>(
            `/api/library/uploads/${uploadId}/parts/${n}`,
            blob,
            {
              signal,
              headers: { 'Content-Type': 'application/octet-stream' },
              onUploadProgress: (e) => {
                loaded[n - 1] = e.loaded
                report()
              },
            },
          )
          loaded[n - 1] = blob.size
          report()
          parts.push(data)
          break
        } catch (err) {
          if (signal.aborted || attempt >= PART_RETRIES) throw err
          loaded[n - 1] = 0
          await new Promise((r) => setTimeout(r, 800 * attempt))
        }
      }
    }
  }

  try {
    await Promise.all(Array.from({ length: Math.min(PARALLEL_PARTS, totalParts) }, worker))
    const { data } = await api.post<{ item: LibraryItem }>(
      `/api/library/uploads/${uploadId}/complete`,
      { parts },
      { signal },
    )
    return data.item
  } catch (err) {
    // free the reservation and the incomplete parts
    api.delete(`/api/library/uploads/${uploadId}`).catch(() => {})
    throw err
  }
}
