import { Hono } from 'hono'
import { z } from 'zod'
import { singleVideoEntryId, SUBJECT_IDS } from '@preParena/shared'
import { getDb } from '../db'
import { authMiddleware } from '../middleware/auth'
import { validate } from '../lib/validate'
import { parseYouTubeLink, YouTubeApiError } from '../lib/youtube'
import {
  addPlaylistToLibrary,
  getPlaylistDetail,
  listLibrary,
  NotFoundError,
  removePlaylistFromLibrary,
  saveVideoProgress,
} from '../services/learning'
import type { AppEnv } from '../types/env'

const router = new Hono<AppEnv>()
router.use('*', authMiddleware)

router.onError((err, c) => {
  if (err instanceof YouTubeApiError) return c.json({ error: err.message }, err.status)
  if (err instanceof NotFoundError) return c.json({ error: err.message }, 404)
  console.error('[learning]', err)
  return c.json({ error: 'Internal server error' }, 500)
})

const addPlaylistSchema = z.object({
  url: z.string().trim().min(1).max(500),
  subject: z.enum(SUBJECT_IDS),
})

const progressSchema = z.object({
  playlistId: z.string().min(1).max(64),
  positionSeconds: z.number().min(0).max(172_800).optional(),
  watchedSeconds: z.number().min(0).max(3_600).optional(),
  completed: z.boolean().optional(),
})

// ─── GET /api/learning/playlists — the user's library with progress totals ───

router.get('/playlists', async (c) => {
  const playlists = await listLibrary(getDb(c.env), c.get('userId'))
  return c.json({ playlists })
})

// ─── POST /api/learning/playlists — import a YouTube playlist or video by URL ─

router.post('/playlists', validate('json', addPlaylistSchema), async (c) => {
  const apiKey = c.env.YOUTUBE_API_KEY
  if (!apiKey) return c.json({ error: 'YOUTUBE_API_KEY is not set in apps/api/.dev.vars' }, 503)

  const { url, subject } = c.req.valid('json')
  const link = parseYouTubeLink(url)
  if (!link) return c.json({ error: 'That is not a YouTube playlist or video link' }, 400)
  const playlistId = link.kind === 'video' ? singleVideoEntryId(link.id) : link.id

  const db = getDb(c.env)
  const userId = c.get('userId')
  await addPlaylistToLibrary(db, apiKey, userId, playlistId, subject)
  return c.json({ playlist: await getPlaylistDetail(db, userId, playlistId) }, 201)
})

// ─── GET /api/learning/playlists/:id — videos with the user's progress ───────

router.get('/playlists/:id', async (c) => {
  const playlist = await getPlaylistDetail(getDb(c.env), c.get('userId'), c.req.param('id'))
  return c.json({ playlist })
})

// ─── DELETE /api/learning/playlists/:id — remove from library (keeps history) ─

router.delete('/playlists/:id', async (c) => {
  const removed = await removePlaylistFromLibrary(getDb(c.env), c.get('userId'), c.req.param('id'))
  if (!removed) return c.json({ error: 'Playlist is not in your library' }, 404)
  return c.json({ success: true })
})

// ─── PUT /api/learning/videos/:videoId/progress — player heartbeat / manual mark

router.put('/videos/:videoId/progress', validate('json', progressSchema), async (c) => {
  const progress = await saveVideoProgress(
    getDb(c.env),
    c.get('userId'),
    c.req.param('videoId'),
    c.req.valid('json'),
  )
  return c.json({ progress })
})

export default router
