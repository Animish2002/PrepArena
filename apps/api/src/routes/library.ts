import { Hono, type Context } from 'hono'
import { and, asc, eq, inArray, max } from 'drizzle-orm'
import { getDb } from '../db'
import { libraryItems, libraryProgress, users } from '../db/schema'
import { authMiddleware } from '../middleware/auth'
import { adminMiddleware, isAdminEmail } from '../middleware/admin'
import {
  BUCKETS,
  FILE_TYPES,
  UPLOAD_PREFIX,
  computeStorageUsage,
  extOf,
  folderOf,
  getBucket,
  invalidateStorageUsage,
  isBucketId,
  naturalCompare,
  parseYouTubeId,
  sanitizeFileName,
  sanitizeFolder,
  signContentPath,
  titleFromKey,
  verifyContentSignature,
  type BucketId,
} from '../lib/storage'
import type { AppEnv } from '../types/env'

const router = new Hono<AppEnv>()
const admin = [authMiddleware, adminMiddleware] as const

// Parts are uploaded through the Worker, so each must stay well under the
// 100 MB request-body limit. R2 needs every part but the last to be equal size.
const PART_SIZE = 10 * 1024 * 1024
const UPLOAD_SESSION_TTL = 24 * 3600

type Item = typeof libraryItems.$inferSelect

interface UploadSession {
  userId: string
  bucket: BucketId
  key: string
  r2UploadId: string
  size: number
  totalParts: number
  ext: keyof typeof FILE_TYPES
  title: string
  description: string | null
  collection: string
  subject: string | null
}

function clean(v: unknown, maxLen: number): string | null {
  if (typeof v !== 'string') return null
  const s = v.trim().slice(0, maxLen)
  return s.length ? s : null
}

function toDto(item: Item, isAdmin: boolean) {
  return {
    id: item.id,
    title: item.title,
    description: item.description,
    collection: item.collection,
    subject: item.subject,
    kind: item.kind,
    source: item.source,
    youtubeId: item.youtubeId,
    fileExt: item.fileExt,
    sizeBytes: item.sizeBytes,
    position: item.position,
    createdAt: item.createdAt,
    thumbnailUrl: item.youtubeId ? `https://i.ytimg.com/vi/${item.youtubeId}/hqdefault.jpg` : null,
    ...(isAdmin ? { bucket: item.bucket, r2Key: item.r2Key } : {}),
  }
}

async function requestIsAdmin(c: Context<AppEnv>) {
  const [u] = await getDb(c.env)
    .select({ email: users.email })
    .from(users)
    .where(eq(users.id, c.get('userId')))
    .limit(1)
  return isAdminEmail(c.env, u?.email)
}

async function nextPosition(c: Context<AppEnv>, collection: string) {
  const [row] = await getDb(c.env)
    .select({ max: max(libraryItems.position) })
    .from(libraryItems)
    .where(eq(libraryItems.collection, collection))
  return (row?.max ?? -1) + 1
}

// ─── GET|HEAD /api/library/:id/content — signed, range-aware streaming ───────
// No JWT here: <video src> can't send headers. Access comes from the HMAC
// signature minted by GET /:id for an authenticated user.

router.on(['GET', 'HEAD'], '/:id/content', async (c) => {
  const id = c.req.param('id')
  const exp = c.req.query('exp') ?? ''
  const sig = c.req.query('sig') ?? ''
  if (!(await verifyContentSignature(c.env.JWT_SECRET, id, exp, sig))) {
    return c.json({ error: 'Link expired or invalid' }, 403)
  }

  const [item] = await getDb(c.env).select().from(libraryItems).where(eq(libraryItems.id, id)).limit(1)
  if (!item || item.source !== 'r2' || !item.r2Key || !isBucketId(item.bucket)) {
    return c.json({ error: 'Not found' }, 404)
  }
  const bucket = getBucket(c.env, item.bucket)

  const headers = new Headers()
  const fileName = item.r2Key.split('/').pop() ?? 'file'
  const disposition = c.req.query('dl') === '1' ? 'attachment' : 'inline'
  headers.set('Content-Disposition', `${disposition}; filename*=UTF-8''${encodeURIComponent(fileName)}`)
  headers.set('Accept-Ranges', 'bytes')
  headers.set('Cache-Control', 'private, max-age=3600')
  headers.set('X-Content-Type-Options', 'nosniff')
  const fallbackType = item.mimeType ?? (item.fileExt && item.fileExt in FILE_TYPES
    ? FILE_TYPES[item.fileExt as keyof typeof FILE_TYPES].mime
    : 'application/octet-stream')

  if (c.req.method === 'HEAD') {
    const head = await bucket.head(item.r2Key)
    if (!head) return c.json({ error: 'Not found' }, 404)
    head.writeHttpMetadata(headers)
    if (!headers.get('Content-Type')) headers.set('Content-Type', fallbackType)
    headers.set('ETag', head.httpEtag)
    headers.set('Content-Length', String(head.size))
    return new Response(null, { status: 200, headers })
  }

  const rangeHeader = c.req.header('Range')
  let obj: R2ObjectBody | null
  try {
    obj = await bucket.get(item.r2Key, rangeHeader ? { range: c.req.raw.headers } : undefined)
  } catch {
    // R2 throws on unsatisfiable ranges
    const head = await bucket.head(item.r2Key)
    if (head) headers.set('Content-Range', `bytes */${head.size}`)
    return new Response(null, { status: 416, headers })
  }
  if (!obj) return c.json({ error: 'Not found' }, 404)

  obj.writeHttpMetadata(headers)
  if (!headers.get('Content-Type')) headers.set('Content-Type', fallbackType)
  headers.set('ETag', obj.httpEtag)

  const r = obj.range as { offset?: number; length?: number; suffix?: number } | undefined
  if (rangeHeader && r) {
    let start: number
    let length: number
    if (r.suffix !== undefined) {
      length = Math.min(r.suffix, obj.size)
      start = obj.size - length
    } else {
      start = r.offset ?? 0
      length = r.length ?? obj.size - start
    }
    headers.set('Content-Range', `bytes ${start}-${start + length - 1}/${obj.size}`)
    headers.set('Content-Length', String(length))
    return new Response(obj.body, { status: 206, headers })
  }

  headers.set('Content-Length', String(obj.size))
  return new Response(obj.body, { status: 200, headers })
})

// ─── GET /api/library — every item, with the caller's progress ──────────────

router.get('/', authMiddleware, async (c) => {
  const db = getDb(c.env)
  const userId = c.get('userId')
  const [items, progress, isAdmin] = await Promise.all([
    db.select().from(libraryItems).orderBy(asc(libraryItems.collection), asc(libraryItems.position)),
    db.select().from(libraryProgress).where(eq(libraryProgress.userId, userId)),
    requestIsAdmin(c),
  ])
  const byItem = new Map(progress.map((p) => [p.itemId, p]))
  return c.json({
    isAdmin,
    items: items.map((i) => {
      const p = byItem.get(i.id)
      return {
        ...toDto(i, isAdmin),
        progress: p
          ? {
              positionSeconds: p.positionSeconds,
              durationSeconds: p.durationSeconds,
              completed: p.completed === 1,
              updatedAt: p.updatedAt,
            }
          : null,
      }
    }),
  })
})

// ─── Admin: storage usage + bucket browser ───────────────────────────────────
// Registered before '/:id' routes so 'admin' is never read as an item id.

router.get('/admin/storage', ...admin, async (c) => {
  const usage = await computeStorageUsage(c.env, { fresh: c.req.query('refresh') === '1' })
  return c.json({ usage })
})

router.get('/admin/buckets', ...admin, (c) =>
  c.json({
    buckets: (Object.keys(BUCKETS) as BucketId[]).map((id) => ({ id, name: BUCKETS[id].name, label: BUCKETS[id].label })),
    partSize: PART_SIZE,
    allowedExtensions: Object.keys(FILE_TYPES),
  }),
)

router.get('/admin/objects', ...admin, async (c) => {
  const bucketId = c.req.query('bucket') ?? 'media'
  if (!isBucketId(bucketId)) return c.json({ error: 'Unknown bucket' }, 400)
  const bucket = getBucket(c.env, bucketId)

  const objects: { key: string; size: number; uploaded: number }[] = []
  let cursor: string | undefined
  do {
    const page = await bucket.list({ cursor, limit: 1000 })
    for (const o of page.objects) objects.push({ key: o.key, size: o.size, uploaded: o.uploaded.getTime() })
    cursor = page.truncated ? page.cursor : undefined
  } while (cursor)

  const registered = await getDb(c.env)
    .select({ id: libraryItems.id, key: libraryItems.r2Key })
    .from(libraryItems)
    .where(eq(libraryItems.bucket, bucketId))
  const regMap = new Map(registered.map((r) => [r.key, r.id]))

  objects.sort((a, b) => naturalCompare(a.key, b.key))
  const folders = [...new Set(objects.map((o) => folderOf(o.key)).filter((f): f is string => !!f))]
  return c.json({
    bucket: bucketId,
    folders,
    objects: objects.map((o) => {
      const ext = extOf(o.key)
      return {
        ...o,
        folder: folderOf(o.key),
        ext,
        kind: ext ? FILE_TYPES[ext].kind : null,
        supported: !!ext,
        itemId: regMap.get(o.key) ?? null,
      }
    }),
  })
})

// Register objects that already sit in a bucket (e.g. uploaded from the dashboard)
router.post('/admin/import', ...admin, async (c) => {
  const body = await c.req.json<{ bucket?: string; keys?: string[]; collection?: string; subject?: string }>()
  if (!isBucketId(body.bucket)) return c.json({ error: 'Unknown bucket' }, 400)
  if (!Array.isArray(body.keys) || body.keys.length === 0) return c.json({ error: 'No keys given' }, 400)
  if (body.keys.length > 500) return c.json({ error: 'Import at most 500 files at a time' }, 400)

  const bucketId = body.bucket
  const bucket = getBucket(c.env, bucketId)
  const db = getDb(c.env)
  const keys = [...new Set(body.keys.filter((k) => typeof k === 'string'))].sort(naturalCompare)

  const existing = await db
    .select({ key: libraryItems.r2Key })
    .from(libraryItems)
    .where(and(eq(libraryItems.bucket, bucketId), inArray(libraryItems.r2Key, keys)))
  const skip = new Set(existing.map((e) => e.key))

  // One listing instead of a head() per key keeps us under the per-request
  // subrequest cap on the Workers free plan.
  const listed = new Map<string, R2Object>()
  let cursor: string | undefined
  do {
    const page = await bucket.list({ cursor, limit: 1000 })
    for (const o of page.objects) listed.set(o.key, o)
    cursor = page.truncated ? page.cursor : undefined
  } while (cursor)

  const userId = c.get('userId')
  const subject = clean(body.subject, 40)
  const positions = new Map<string, number>()
  const rows: (typeof libraryItems.$inferInsert)[] = []
  const skipped: { key: string; reason: string }[] = []

  for (const key of keys) {
    if (skip.has(key)) {
      skipped.push({ key, reason: 'already in library' })
      continue
    }
    const ext = extOf(key)
    if (!ext) {
      skipped.push({ key, reason: 'unsupported file type' })
      continue
    }
    const head = listed.get(key)
    if (!head) {
      skipped.push({ key, reason: 'not found in bucket' })
      continue
    }
    const collection = clean(body.collection, 120) ?? folderOf(key) ?? BUCKETS[bucketId].label
    if (!positions.has(collection)) positions.set(collection, await nextPosition(c, collection))
    const position = positions.get(collection)!
    positions.set(collection, position + 1)

    rows.push({
      id: crypto.randomUUID(),
      title: titleFromKey(key).slice(0, 200) || key,
      collection,
      subject,
      kind: FILE_TYPES[ext].kind,
      source: 'r2',
      bucket: bucketId,
      r2Key: key,
      fileExt: ext,
      mimeType: FILE_TYPES[ext].mime,
      sizeBytes: head.size,
      position,
      createdBy: userId,
      createdAt: Date.now(),
    })
  }

  // D1 caps bound parameters per statement, so insert in small batches
  for (let i = 0; i < rows.length; i += 5) await db.insert(libraryItems).values(rows.slice(i, i + 5))
  return c.json({ imported: rows.length, skipped })
})

// ─── Admin: add a YouTube video ──────────────────────────────────────────────

router.post('/youtube', ...admin, async (c) => {
  const body = await c.req.json<{ url?: string; title?: string; description?: string; collection?: string; subject?: string }>()
  const youtubeId = parseYouTubeId(body.url ?? '')
  if (!youtubeId) return c.json({ error: 'That does not look like a YouTube link' }, 400)

  let title = clean(body.title, 200)
  if (!title) {
    try {
      const res = await fetch(
        `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${youtubeId}`)}`,
      )
      if (res.ok) title = clean(((await res.json()) as { title?: string }).title, 200)
    } catch {
      // fall through to the generic title
    }
  }

  const collection = clean(body.collection, 120) ?? 'YouTube'
  const item: typeof libraryItems.$inferInsert = {
    id: crypto.randomUUID(),
    title: title ?? `YouTube video ${youtubeId}`,
    description: clean(body.description, 2000),
    collection,
    subject: clean(body.subject, 40),
    kind: 'video',
    source: 'youtube',
    youtubeId,
    position: await nextPosition(c, collection),
    createdBy: c.get('userId'),
    createdAt: Date.now(),
  }
  await getDb(c.env).insert(libraryItems).values(item)
  return c.json({ item: toDto(item as Item, true) }, 201)
})

// ─── Admin: chunked upload into R2 (multipart through the binding) ───────────

router.post('/uploads', ...admin, async (c) => {
  const body = await c.req.json<{
    bucket?: string
    folder?: string
    fileName?: string
    size?: number
    title?: string
    description?: string
    collection?: string
    subject?: string
  }>()
  if (!isBucketId(body.bucket)) return c.json({ error: 'Unknown bucket' }, 400)
  const fileName = sanitizeFileName(body.fileName ?? '')
  const ext = extOf(fileName)
  if (!ext) {
    return c.json({ error: `Unsupported file type. Allowed: ${Object.keys(FILE_TYPES).join(', ')}` }, 400)
  }
  const size = Number(body.size)
  if (!Number.isInteger(size) || size <= 0) return c.json({ error: 'Invalid file size' }, 400)

  // Free-tier guard: live usage + other in-flight uploads + this file must fit
  const usage = await computeStorageUsage(c.env, { fresh: true })
  if (usage.usedBytes + usage.reservedBytes + size > usage.safeLimitBytes) {
    return c.json(
      {
        error: 'Upload would exceed the R2 free-tier storage limit',
        usage,
        requestedBytes: size,
      },
      413,
    )
  }

  const bucketId = body.bucket
  const bucket = getBucket(c.env, bucketId)
  const folder = sanitizeFolder(body.folder ?? '')
  const dot = fileName.lastIndexOf('.')
  const stem = fileName.slice(0, dot)
  const extPart = fileName.slice(dot)
  let key = folder ? `${folder}/${fileName}` : fileName
  for (let n = 2; (await bucket.head(key)) && n < 100; n++) {
    key = `${folder ? `${folder}/` : ''}${stem} (${n})${extPart}`
  }

  const mpu = await bucket.createMultipartUpload(key, { httpMetadata: { contentType: FILE_TYPES[ext].mime } })
  const sid = crypto.randomUUID()
  const session: UploadSession = {
    userId: c.get('userId'),
    bucket: bucketId,
    key,
    r2UploadId: mpu.uploadId,
    size,
    totalParts: Math.max(1, Math.ceil(size / PART_SIZE)),
    ext,
    title: clean(body.title, 200) ?? titleFromKey(fileName),
    description: clean(body.description, 2000),
    collection: clean(body.collection, 120) ?? (folder || BUCKETS[bucketId].label),
    subject: clean(body.subject, 40),
  }
  // metadata.size lets reservedUploadBytes() sum in-flight uploads from a list call
  await c.env.KV.put(UPLOAD_PREFIX + sid, JSON.stringify(session), {
    expirationTtl: UPLOAD_SESSION_TTL,
    metadata: { size },
  })

  return c.json({ uploadId: sid, key, partSize: PART_SIZE, totalParts: session.totalParts }, 201)
})

async function loadSession(c: Context<AppEnv>) {
  const session = await c.env.KV.get<UploadSession>(UPLOAD_PREFIX + c.req.param('sid'), 'json')
  if (!session || session.userId !== c.get('userId')) return null
  return session
}

router.put('/uploads/:sid/parts/:n', ...admin, async (c) => {
  const session = await loadSession(c)
  if (!session) return c.json({ error: 'Upload session not found or expired' }, 404)

  const n = Number(c.req.param('n'))
  if (!Number.isInteger(n) || n < 1 || n > session.totalParts) return c.json({ error: 'Bad part number' }, 400)
  const expected = n < session.totalParts ? PART_SIZE : session.size - (session.totalParts - 1) * PART_SIZE

  const declared = Number(c.req.header('Content-Length'))
  if (Number.isFinite(declared) && declared !== expected) {
    return c.json({ error: `Part ${n} must be exactly ${expected} bytes` }, 400)
  }
  const data = await c.req.arrayBuffer()
  if (data.byteLength !== expected) return c.json({ error: `Part ${n} must be exactly ${expected} bytes` }, 400)

  const mpu = getBucket(c.env, session.bucket).resumeMultipartUpload(session.key, session.r2UploadId)
  const part = await mpu.uploadPart(n, data)
  return c.json({ partNumber: part.partNumber, etag: part.etag })
})

router.post('/uploads/:sid/complete', ...admin, async (c) => {
  const session = await loadSession(c)
  if (!session) return c.json({ error: 'Upload session not found or expired' }, 404)
  const body = await c.req.json<{ parts?: { partNumber: number; etag: string }[] }>()
  const parts = (body.parts ?? []).slice().sort((a, b) => a.partNumber - b.partNumber)
  if (parts.length !== session.totalParts) {
    return c.json({ error: `Expected ${session.totalParts} parts, got ${parts.length}` }, 400)
  }

  const bucket = getBucket(c.env, session.bucket)
  const mpu = bucket.resumeMultipartUpload(session.key, session.r2UploadId)
  const obj = await mpu.complete(parts)
  if (obj.size !== session.size) {
    await bucket.delete(session.key)
    await c.env.KV.delete(UPLOAD_PREFIX + c.req.param('sid'))
    return c.json({ error: 'Uploaded size did not match the file; upload discarded' }, 400)
  }

  const item: typeof libraryItems.$inferInsert = {
    id: crypto.randomUUID(),
    title: session.title,
    description: session.description,
    collection: session.collection,
    subject: session.subject,
    kind: FILE_TYPES[session.ext].kind,
    source: 'r2',
    bucket: session.bucket,
    r2Key: session.key,
    fileExt: session.ext,
    mimeType: FILE_TYPES[session.ext].mime,
    sizeBytes: obj.size,
    position: await nextPosition(c, session.collection),
    createdBy: c.get('userId'),
    createdAt: Date.now(),
  }
  await getDb(c.env).insert(libraryItems).values(item)
  await c.env.KV.delete(UPLOAD_PREFIX + c.req.param('sid'))
  await invalidateStorageUsage(c.env)
  return c.json({ item: toDto(item as Item, true) }, 201)
})

router.delete('/uploads/:sid', ...admin, async (c) => {
  const session = await loadSession(c)
  if (!session) return c.json({ ok: true })
  try {
    await getBucket(c.env, session.bucket).resumeMultipartUpload(session.key, session.r2UploadId).abort()
  } catch {
    // already aborted or completed
  }
  await c.env.KV.delete(UPLOAD_PREFIX + c.req.param('sid'))
  return c.json({ ok: true })
})

// ─── GET /api/library/:id — item + a signed content URL ──────────────────────

router.get('/:id', authMiddleware, async (c) => {
  const db = getDb(c.env)
  const id = c.req.param('id')
  const [item] = await db.select().from(libraryItems).where(eq(libraryItems.id, id)).limit(1)
  if (!item) return c.json({ error: 'Not found' }, 404)

  const [progress] = await db
    .select()
    .from(libraryProgress)
    .where(and(eq(libraryProgress.userId, c.get('userId')), eq(libraryProgress.itemId, id)))
    .limit(1)

  let contentUrl: string | null = null
  let expiresAt: number | null = null
  if (item.source === 'r2') {
    const signed = await signContentPath(c.env.JWT_SECRET, id)
    contentUrl = `${new URL(c.req.url).origin}/api/library/${id}/content?${signed.query}`
    expiresAt = signed.expiresAt
  }

  return c.json({
    item: {
      ...toDto(item, await requestIsAdmin(c)),
      progress: progress
        ? {
            positionSeconds: progress.positionSeconds,
            durationSeconds: progress.durationSeconds,
            completed: progress.completed === 1,
            updatedAt: progress.updatedAt,
          }
        : null,
    },
    contentUrl,
    expiresAt,
  })
})

// ─── PUT /api/library/:id/progress — resume position / completion ───────────

router.put('/:id/progress', authMiddleware, async (c) => {
  const id = c.req.param('id')
  const body = await c.req.json<{ positionSeconds?: number; durationSeconds?: number; completed?: boolean }>()
  const db = getDb(c.env)
  const [item] = await db.select({ id: libraryItems.id }).from(libraryItems).where(eq(libraryItems.id, id)).limit(1)
  if (!item) return c.json({ error: 'Not found' }, 404)

  const positionSeconds = Math.max(0, Math.floor(Number(body.positionSeconds) || 0))
  const durationSeconds = Number.isFinite(Number(body.durationSeconds))
    ? Math.max(0, Math.floor(Number(body.durationSeconds)))
    : null
  // completed: true marks done, false un-marks, omitted leaves it as is � so
  // re-watching a finished video from the start doesn't reset it.
  const completedSet = typeof body.completed === 'boolean' ? { completed: body.completed ? 1 : 0 } : {}
  const values = {
    userId: c.get('userId'),
    itemId: id,
    positionSeconds,
    durationSeconds,
    completed: body.completed ? 1 : 0,
    updatedAt: Date.now(),
  }
  await db
    .insert(libraryProgress)
    .values(values)
    .onConflictDoUpdate({
      target: [libraryProgress.userId, libraryProgress.itemId],
      set: { positionSeconds, durationSeconds, updatedAt: values.updatedAt, ...completedSet },
    })
  return c.json({ ok: true })
})

// ─── Admin: edit / delete ────────────────────────────────────────────────────

router.put('/:id', ...admin, async (c) => {
  const body = await c.req.json<{ title?: string; description?: string; collection?: string; subject?: string; position?: number }>()
  const set: Partial<typeof libraryItems.$inferInsert> = {}
  if (body.title !== undefined) {
    const t = clean(body.title, 200)
    if (!t) return c.json({ error: 'Title cannot be empty' }, 400)
    set.title = t
  }
  if (body.description !== undefined) set.description = clean(body.description, 2000)
  if (body.collection !== undefined) set.collection = clean(body.collection, 120) ?? 'General'
  if (body.subject !== undefined) set.subject = clean(body.subject, 40)
  if (body.position !== undefined && Number.isInteger(body.position)) set.position = body.position
  if (Object.keys(set).length === 0) return c.json({ error: 'Nothing to update' }, 400)

  const db = getDb(c.env)
  await db.update(libraryItems).set(set).where(eq(libraryItems.id, c.req.param('id')))
  const [item] = await db.select().from(libraryItems).where(eq(libraryItems.id, c.req.param('id'))).limit(1)
  if (!item) return c.json({ error: 'Not found' }, 404)
  return c.json({ item: toDto(item, true) })
})

router.delete('/:id', ...admin, async (c) => {
  const db = getDb(c.env)
  const id = c.req.param('id')
  const [item] = await db.select().from(libraryItems).where(eq(libraryItems.id, id)).limit(1)
  if (!item) return c.json({ error: 'Not found' }, 404)

  const deleteFile = c.req.query('deleteFile') === '1'
  if (deleteFile && item.source === 'r2' && item.r2Key && isBucketId(item.bucket)) {
    await getBucket(c.env, item.bucket).delete(item.r2Key)
    await invalidateStorageUsage(c.env)
  }
  await db.delete(libraryProgress).where(eq(libraryProgress.itemId, id))
  await db.delete(libraryItems).where(eq(libraryItems.id, id))
  return c.json({ ok: true, fileDeleted: deleteFile && item.source === 'r2' })
})

export default router
