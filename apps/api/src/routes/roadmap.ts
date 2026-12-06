import { Hono, type Context } from 'hono'
import { z } from 'zod'
import { findTopic, TOPIC_STATUSES } from '@preParena/shared'
import { getDb } from '../db'
import { authMiddleware } from '../middleware/auth'
import { validate } from '../lib/validate'
import {
  addResource,
  deleteResource,
  getRoadmapProgress,
  getTopicDetail,
  ResourceLimitError,
  updateTopic,
} from '../services/roadmap'
import type { AppEnv } from '../types/env'

const router = new Hono<AppEnv>()
router.use('*', authMiddleware)

router.onError((err, c) => {
  if (err instanceof ResourceLimitError) return c.json({ error: err.message }, 400)
  console.error('[roadmap]', err)
  return c.json({ error: 'Internal server error' }, 500)
})

const updateSchema = z
  .object({
    status: z.enum(TOPIC_STATUSES).optional(),
    notes: z.string().max(20_000).optional(),
  })
  .refine((v) => v.status !== undefined || v.notes !== undefined, { message: 'Nothing to update' })

const resourceSchema = z.object({
  // http(s) only — these are rendered as links, so javascript: URLs must never get in
  url: z.url({ protocol: /^https?$/ }).max(2_000),
  title: z.string().trim().max(200).optional(),
})

/** Topic ids come from the shared curriculum; anything else is a 404. */
function topicIdOr404(c: Context<AppEnv>): string | Response {
  const id = c.req.param('topicId') ?? ''
  return findTopic(id) ? id : c.json({ error: 'Unknown roadmap topic' }, 404)
}

// ─── GET /api/roadmap/progress — status of every touched topic + question-bank tallies

router.get('/progress', async (c) => {
  return c.json(await getRoadmapProgress(getDb(c.env), c.get('userId')))
})

// ─── GET /api/roadmap/topics/:topicId — status, notes and the user's own links

router.get('/topics/:topicId', async (c) => {
  const topicId = topicIdOr404(c)
  if (topicId instanceof Response) return topicId
  return c.json(await getTopicDetail(getDb(c.env), c.get('userId'), topicId))
})

// ─── PUT /api/roadmap/topics/:topicId — update status and/or notes

router.put('/topics/:topicId', validate('json', updateSchema), async (c) => {
  const topicId = topicIdOr404(c)
  if (topicId instanceof Response) return topicId
  const state = await updateTopic(getDb(c.env), c.get('userId'), topicId, c.req.valid('json'))
  return c.json(state)
})

// ─── POST /api/roadmap/topics/:topicId/resources — save a link to a topic

router.post('/topics/:topicId/resources', validate('json', resourceSchema), async (c) => {
  const topicId = topicIdOr404(c)
  if (topicId instanceof Response) return topicId
  const resource = await addResource(getDb(c.env), c.get('userId'), topicId, c.req.valid('json'))
  return c.json({ resource }, 201)
})

// ─── DELETE /api/roadmap/resources/:resourceId

router.delete('/resources/:resourceId', async (c) => {
  const deleted = await deleteResource(getDb(c.env), c.get('userId'), c.req.param('resourceId'))
  if (!deleted) return c.json({ error: 'Resource not found' }, 404)
  return c.json({ success: true })
})

export default router
