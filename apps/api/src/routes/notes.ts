import { Hono } from 'hono'
import { z } from 'zod'
import { and, desc, eq, like, or } from 'drizzle-orm'
import { getDb } from '../db'
import { videoNotes } from '../db/schema'
import { authMiddleware } from '../middleware/auth'
import { validate } from '../lib/validate'
import type { AppEnv } from '../types/env'

// D1 rows max out at 2 MB; keep the two JSON blobs comfortably below that.
export const MAX_DOC_BYTES = 400_000
export const MAX_CANVAS_BYTES = 1_400_000
const PREVIEW_CHARS = 240

const router = new Hono<AppEnv>()
router.use('*', authMiddleware)

// youtube / r2 = video notes; problem = notes on a practice problem
const sourceSchema = z.enum(['youtube', 'r2', 'problem'])
const keySchema = z.string().trim().min(1).max(120)

const byteLength = (s: string) => new TextEncoder().encode(s).length
const countWords = (s: string) => (s.trim() ? s.trim().split(/\s+/).length : 0)

/** Elements Excalidraw still considers live (it soft-deletes with isDeleted). */
function liveCanvasElements(canvas: unknown): number {
  const els = (canvas as { elements?: { isDeleted?: boolean }[] } | null)?.elements
  return Array.isArray(els) ? els.filter((e) => !e?.isDeleted).length : 0
}

function parseJson(text: string | null): unknown {
  if (!text) return null
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

// ─── GET /api/notes — every note of mine (no heavy bodies) ───────────────────

router.get('/', async (c) => {
  const source = c.req.query('source')
  const q = c.req.query('q')?.trim().slice(0, 100)
  const conditions = [eq(videoNotes.userId, c.get('userId'))]
  if (source === 'youtube' || source === 'r2' || source === 'problem') conditions.push(eq(videoNotes.source, source))
  if (q) {
    const pattern = `%${q}%`
    conditions.push(
      or(
        like(videoNotes.plainText, pattern),
        like(videoNotes.videoTitle, pattern),
        like(videoNotes.containerTitle, pattern),
      )!,
    )
  }

  const rows = await getDb(c.env)
    .select({
      source: videoNotes.source,
      videoKey: videoNotes.videoKey,
      containerId: videoNotes.containerId,
      containerTitle: videoNotes.containerTitle,
      videoTitle: videoNotes.videoTitle,
      plainText: videoNotes.plainText,
      wordCount: videoNotes.wordCount,
      canvasElements: videoNotes.canvasElements,
      createdAt: videoNotes.createdAt,
      updatedAt: videoNotes.updatedAt,
    })
    .from(videoNotes)
    .where(and(...conditions))
    .orderBy(desc(videoNotes.updatedAt))
    .limit(500)

  return c.json({
    notes: rows.map(({ plainText, ...r }) => ({ ...r, preview: plainText.slice(0, PREVIEW_CHARS) })),
  })
})

// ─── GET /api/notes/:source/:videoKey — one full note ────────────────────────

router.get('/:source/:videoKey', async (c) => {
  const source = sourceSchema.safeParse(c.req.param('source'))
  const videoKey = keySchema.safeParse(c.req.param('videoKey'))
  if (!source.success || !videoKey.success) return c.json({ error: 'Bad note address' }, 400)

  const [row] = await getDb(c.env)
    .select()
    .from(videoNotes)
    .where(
      and(
        eq(videoNotes.userId, c.get('userId')),
        eq(videoNotes.source, source.data),
        eq(videoNotes.videoKey, videoKey.data),
      ),
    )
    .limit(1)

  if (!row) return c.json({ note: null })
  const { doc, canvas, userId: _userId, ...rest } = row
  return c.json({ note: { ...rest, doc: parseJson(doc), canvas: parseJson(canvas) } })
})

// ─── PUT /api/notes/:source/:videoKey — save (doc and/or canvas) ─────────────

const saveSchema = z.object({
  containerId: keySchema,
  containerTitle: z.string().trim().min(1).max(200),
  videoTitle: z.string().trim().min(1).max(300),
  // omitted = keep what's stored
  doc: z.array(z.unknown()).optional(),
  plainText: z.string().max(200_000).optional(),
  canvas: z
    .object({ elements: z.array(z.unknown()), appState: z.record(z.string(), z.unknown()).optional(), files: z.record(z.string(), z.unknown()).optional() })
    .optional(),
})

router.put('/:source/:videoKey', validate('json', saveSchema), async (c) => {
  const source = sourceSchema.safeParse(c.req.param('source'))
  const videoKey = keySchema.safeParse(c.req.param('videoKey'))
  if (!source.success || !videoKey.success) return c.json({ error: 'Bad note address' }, 400)
  const body = c.req.valid('json')

  const docText = body.doc !== undefined ? JSON.stringify(body.doc) : undefined
  const canvasText = body.canvas !== undefined ? JSON.stringify(body.canvas) : undefined
  if (docText && byteLength(docText) > MAX_DOC_BYTES) {
    return c.json({ error: 'These notes are too long to save in one page. Split them across videos.' }, 413)
  }
  if (canvasText && byteLength(canvasText) > MAX_CANVAS_BYTES) {
    return c.json({ error: 'The canvas is too large to save (big pasted images?). Remove an image and try again.' }, 413)
  }

  const db = getDb(c.env)
  const where = and(
    eq(videoNotes.userId, c.get('userId')),
    eq(videoNotes.source, source.data),
    eq(videoNotes.videoKey, videoKey.data),
  )
  const [existing] = await db
    .select({ plainText: videoNotes.plainText, canvasElements: videoNotes.canvasElements, createdAt: videoNotes.createdAt })
    .from(videoNotes)
    .where(where)
    .limit(1)

  const plainText = body.plainText !== undefined ? body.plainText : (existing?.plainText ?? '')
  const canvasElements = body.canvas !== undefined ? liveCanvasElements(body.canvas) : (existing?.canvasElements ?? 0)
  const now = Date.now()

  // A note with no text and nothing drawn is removed rather than kept empty
  if (!plainText.trim() && canvasElements === 0) {
    if (existing) await db.delete(videoNotes).where(where)
    return c.json({ note: null, deleted: !!existing })
  }

  const values = {
    containerId: body.containerId,
    containerTitle: body.containerTitle,
    videoTitle: body.videoTitle,
    plainText,
    wordCount: countWords(plainText),
    canvasElements,
    updatedAt: now,
    ...(docText !== undefined ? { doc: docText } : {}),
    ...(canvasText !== undefined ? { canvas: canvasText } : {}),
  }

  if (existing) {
    await db.update(videoNotes).set(values).where(where)
  } else {
    await db.insert(videoNotes).values({
      userId: c.get('userId'),
      source: source.data,
      videoKey: videoKey.data,
      createdAt: now,
      ...values,
    })
  }

  return c.json({
    note: {
      source: source.data,
      videoKey: videoKey.data,
      wordCount: values.wordCount,
      canvasElements,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    },
  })
})

// ─── DELETE /api/notes/:source/:videoKey ─────────────────────────────────────

router.delete('/:source/:videoKey', async (c) => {
  const source = sourceSchema.safeParse(c.req.param('source'))
  const videoKey = keySchema.safeParse(c.req.param('videoKey'))
  if (!source.success || !videoKey.success) return c.json({ error: 'Bad note address' }, 400)
  await getDb(c.env)
    .delete(videoNotes)
    .where(
      and(
        eq(videoNotes.userId, c.get('userId')),
        eq(videoNotes.source, source.data),
        eq(videoNotes.videoKey, videoKey.data),
      ),
    )
  return c.json({ ok: true })
})

export default router
