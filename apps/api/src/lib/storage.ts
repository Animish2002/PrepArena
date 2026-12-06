import type { Env } from '../types/env'

// ─── Buckets ──────────────────────────────────────────────────────────────────
// Logical ids are stored in library_items.bucket so a bucket can be renamed or
// rebound in wrangler.toml without touching the database.

export const BUCKETS = {
  media: { binding: 'MEDIA', name: 'system-design-arpit-bhayani', label: 'System Design (Arpit Bhayani)' },
  storage: { binding: 'R2', name: 'preparena-storage', label: 'PrepArena Storage' },
} as const

export type BucketId = keyof typeof BUCKETS

export function isBucketId(v: unknown): v is BucketId {
  return typeof v === 'string' && v in BUCKETS
}

export function getBucket(env: Env, id: BucketId): R2Bucket {
  return env[BUCKETS[id].binding]
}

// ─── File types ───────────────────────────────────────────────────────────────

export const FILE_TYPES = {
  mp4: { kind: 'video', mime: 'video/mp4' },
  m4v: { kind: 'video', mime: 'video/mp4' },
  webm: { kind: 'video', mime: 'video/webm' },
  pdf: { kind: 'document', mime: 'application/pdf' },
  md: { kind: 'document', mime: 'text/markdown; charset=utf-8' },
  markdown: { kind: 'document', mime: 'text/markdown; charset=utf-8' },
  txt: { kind: 'document', mime: 'text/plain; charset=utf-8' },
  docx: {
    kind: 'document',
    mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  },
} as const

export type FileExt = keyof typeof FILE_TYPES

export function extOf(key: string): FileExt | null {
  const m = /\.([a-z0-9]+)$/i.exec(key)
  const ext = m?.[1]?.toLowerCase()
  return ext && ext in FILE_TYPES ? (ext as FileExt) : null
}

// ─── Key helpers ──────────────────────────────────────────────────────────────

/** Keeps letters, digits, space, dot, dash, underscore and '/' separators. */
export function sanitizeFolder(folder: string): string {
  return folder
    .split('/')
    .map((seg) => seg.replace(/[^\w .-]+/g, '-').replace(/\s+/g, ' ').trim())
    .filter((seg) => seg && seg !== '.' && seg !== '..')
    .join('/')
}

export function sanitizeFileName(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? 'file'
  return base.replace(/[^\w .-]+/g, '-').replace(/\s+/g, ' ').trim() || 'file'
}

/**
 * "19. Data Redundancy _ Recovery.mp4" → "Data Redundancy & Recovery"
 * "03_consistent-hashing.mp4"          → "consistent hashing"
 * Leading numbering is dropped; order is kept in library_items.position.
 */
export function titleFromKey(key: string): string {
  const base = (key.split('/').pop() ?? key).replace(/\.[^.]+$/, '')
  // OS-mangled '&' shows up as ' _ '
  let t = base.replace(/\s_\s/g, ' & ')
  // slug-style names (no spaces) use - and _ as separators; otherwise keep hyphens
  t = /\s/.test(t) ? t.replace(/_+/g, ' ') : t.replace(/[-_]+/g, ' ')
  const stripped = t.replace(/^\d{1,3}\s*[.)\]:-]?\s+/, '').trim()
  return (stripped || t).replace(/\s+/g, ' ').trim()
}

/** Top-level folder of a key, or null when the key sits at the bucket root. */
export function folderOf(key: string): string | null {
  const i = key.lastIndexOf('/')
  return i > 0 ? key.slice(0, i) : null
}

export const naturalCompare = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })
  .compare

// ─── Usage / quota ────────────────────────────────────────────────────────────

export interface BucketUsage {
  id: string
  name: string
  label: string
  bytes: number
  objects: number
  // 'live' = summed from a full object listing right now;
  // 'analytics' = Cloudflare GraphQL storage metrics (can lag a few hours)
  source: 'live' | 'analytics'
}

export interface StorageUsage {
  usedBytes: number
  reservedBytes: number
  limitBytes: number
  reserveBytes: number
  // usable ceiling: limit - reserve
  safeLimitBytes: number
  availableBytes: number
  buckets: BucketUsage[]
  // false when CF_API_TOKEN is missing and other account buckets are unknown
  accountWide: boolean
  computedAt: number
}

const USAGE_CACHE_KEY = 'library:usage'
const USAGE_CACHE_TTL = 300 // seconds
export const UPLOAD_PREFIX = 'library:upload:'

function numVar(v: string | undefined, fallback: number): number {
  const n = Number(v)
  return Number.isFinite(n) && n > 0 ? n : fallback
}

async function liveBucketUsage(bucket: R2Bucket): Promise<{ bytes: number; objects: number }> {
  let bytes = 0
  let objects = 0
  let cursor: string | undefined
  do {
    const page = await bucket.list({ cursor, limit: 1000 })
    for (const o of page.objects) {
      bytes += o.size
      objects++
    }
    cursor = page.truncated ? page.cursor : undefined
  } while (cursor)
  return { bytes, objects }
}

/** Storage metrics for every bucket in the account (needs CF_API_TOKEN). */
async function analyticsBucketUsage(env: Env): Promise<BucketUsage[] | null> {
  if (!env.CF_API_TOKEN || !env.CF_ACCOUNT_ID) return null
  const now = new Date()
  const since = new Date(now.getTime() - 2 * 24 * 3600 * 1000)
  const query = `
    query ($accountTag: String, $filter: R2StorageAdaptiveGroupsFilter_InputObject) {
      viewer {
        accounts(filter: { accountTag: $accountTag }) {
          r2StorageAdaptiveGroups(limit: 1000, filter: $filter, orderBy: [datetime_DESC]) {
            max { objectCount payloadSize metadataSize }
            dimensions { bucketName datetime }
          }
        }
      }
    }`
  try {
    const res = await fetch('https://api.cloudflare.com/client/v4/graphql', {
      method: 'POST',
      headers: { Authorization: `Bearer ${env.CF_API_TOKEN}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query,
        variables: {
          accountTag: env.CF_ACCOUNT_ID,
          filter: { datetime_geq: since.toISOString(), datetime_leq: now.toISOString() },
        },
      }),
    })
    if (!res.ok) return null
    const json = (await res.json()) as {
      data?: {
        viewer?: {
          accounts?: {
            r2StorageAdaptiveGroups?: {
              max: { objectCount: number; payloadSize: number; metadataSize: number }
              dimensions: { bucketName: string }
            }[]
          }[]
        }
      }
    }
    const rows = json.data?.viewer?.accounts?.[0]?.r2StorageAdaptiveGroups
    if (!rows) return null
    // rows are newest-first; keep the latest sample per bucket
    const latest = new Map<string, BucketUsage>()
    for (const r of rows) {
      const name = r.dimensions.bucketName
      if (latest.has(name)) continue
      latest.set(name, {
        id: name,
        name,
        label: name,
        bytes: (r.max.payloadSize ?? 0) + (r.max.metadataSize ?? 0),
        objects: r.max.objectCount ?? 0,
        source: 'analytics',
      })
    }
    return [...latest.values()]
  } catch {
    return null
  }
}

/** Bytes promised to uploads that have started but not completed yet. */
export async function reservedUploadBytes(env: Env): Promise<number> {
  let total = 0
  let cursor: string | undefined
  do {
    const page = await env.KV.list<{ size: number }>({ prefix: UPLOAD_PREFIX, cursor })
    for (const k of page.keys) total += k.metadata?.size ?? 0
    cursor = page.list_complete ? undefined : page.cursor
  } while (cursor)
  return total
}

export async function computeStorageUsage(env: Env, opts: { fresh?: boolean } = {}): Promise<StorageUsage> {
  if (!opts.fresh) {
    const cached = await env.KV.get<StorageUsage>(USAGE_CACHE_KEY, 'json')
    if (cached) return cached
  }

  const bound = await Promise.all(
    (Object.keys(BUCKETS) as BucketId[]).map(async (id): Promise<BucketUsage> => {
      const { bytes, objects } = await liveBucketUsage(getBucket(env, id))
      return { id, name: BUCKETS[id].name, label: BUCKETS[id].label, bytes, objects, source: 'live' }
    }),
  )
  const boundNames = new Set(bound.map((b) => b.name))
  const analytics = await analyticsBucketUsage(env)
  const others = (analytics ?? []).filter((b) => !boundNames.has(b.name))

  const buckets = [...bound, ...others]
  const usedBytes = buckets.reduce((s, b) => s + b.bytes, 0)
  const reservedBytes = await reservedUploadBytes(env)
  const limitBytes = numVar(env.STORAGE_LIMIT_BYTES, 10_000_000_000)
  const reserveBytes = numVar(env.STORAGE_RESERVE_BYTES, 500_000_000)
  const safeLimitBytes = Math.max(0, limitBytes - reserveBytes)

  const usage: StorageUsage = {
    usedBytes,
    reservedBytes,
    limitBytes,
    reserveBytes,
    safeLimitBytes,
    availableBytes: Math.max(0, safeLimitBytes - usedBytes - reservedBytes),
    buckets,
    accountWide: analytics !== null,
    computedAt: Date.now(),
  }
  await env.KV.put(USAGE_CACHE_KEY, JSON.stringify(usage), { expirationTtl: USAGE_CACHE_TTL })
  return usage
}

export async function invalidateStorageUsage(env: Env) {
  await env.KV.delete(USAGE_CACHE_KEY)
}

// ─── Signed content URLs ──────────────────────────────────────────────────────
// <video>/<iframe> elements can't send an Authorization header, so content is
// served from a short-lived HMAC-signed URL instead of the user's JWT.

const enc = new TextEncoder()

async function hmac(secret: string, data: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, [
    'sign',
  ])
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(data)))
  let bin = ''
  for (const b of sig) bin += String.fromCharCode(b)
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export const CONTENT_URL_TTL_SECONDS = 12 * 3600

export async function signContentPath(secret: string, itemId: string, ttl = CONTENT_URL_TTL_SECONDS) {
  const exp = Math.floor(Date.now() / 1000) + ttl
  const sig = await hmac(secret, `library:${itemId}:${exp}`)
  return { query: `exp=${exp}&sig=${sig}`, expiresAt: exp * 1000 }
}

export async function verifyContentSignature(secret: string, itemId: string, exp: string, sig: string) {
  const expNum = Number(exp)
  if (!Number.isFinite(expNum) || expNum * 1000 < Date.now()) return false
  const expected = await hmac(secret, `library:${itemId}:${expNum}`)
  if (expected.length !== sig.length) return false
  let diff = 0
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ sig.charCodeAt(i)
  return diff === 0
}

// ─── YouTube ──────────────────────────────────────────────────────────────────

export function parseYouTubeId(input: string): string | null {
  const s = input.trim()
  if (/^[\w-]{11}$/.test(s)) return s
  let url: URL
  try {
    url = new URL(s.startsWith('http') ? s : `https://${s}`)
  } catch {
    return null
  }
  const host = url.hostname.replace(/^(www|m|music)\./, '')
  let id: string | null = null
  if (host === 'youtu.be') id = url.pathname.slice(1).split('/')[0]
  else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    if (url.pathname === '/watch') id = url.searchParams.get('v')
    else {
      const m = /^\/(embed|shorts|live|v)\/([\w-]{11})/.exec(url.pathname)
      id = m?.[2] ?? null
    }
  }
  return id && /^[\w-]{11}$/.test(id) ? id : null
}
