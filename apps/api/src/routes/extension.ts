// Routes called by the browser extension. They accept both session JWTs and
// personal API tokens. Mounted at /api in index.ts, before the progress router,
// so /api/progress/complete is matched here first.

import { Hono } from 'hono'
import { eq } from 'drizzle-orm'
import { z } from 'zod'
import { getDb } from '../db'
import { problems, users } from '../db/schema'
import { flexAuthMiddleware } from '../middleware/auth'
import { validate } from '../lib/validate'
import { recordSolve } from '../services/progress'
import type { AppEnv } from '../types/env'

const router = new Hono<AppEnv>()
// Middleware is attached per route: this router is mounted at /api, so a
// router.use('*') here would also run on every other /api/* route, including public ones.

// ─── GET /api/extension/me ────────────────────────────────────────────────────
// Lets the extension popup verify its token ("Test connection").

router.get('/extension/me', flexAuthMiddleware, async (c) => {
  const [user] = await getDb(c.env)
    .select({ username: users.username, leetcodeUsername: users.leetcodeUsername })
    .from(users)
    .where(eq(users.id, c.get('userId')))
    .limit(1)

  if (!user) return c.json({ error: 'User not found' }, 404)
  return c.json(user)
})

// ─── POST /api/progress/complete ──────────────────────────────────────────────
// Marks a problem solved by LeetCode slug. Called by the extension in real
// time after a submission is accepted on leetcode.com. Goes through the same
// recordSolve path as the app, so it earns XP, revisions and challenge credit.

const completeSchema = z.object({
  leetcodeSlug: z.string().trim().min(1).max(200),
})

router.post('/progress/complete', flexAuthMiddleware, validate('json', completeSchema), async (c) => {
  const { leetcodeSlug } = c.req.valid('json')
  const db = getDb(c.env)

  const [problem] = await db.select().from(problems).where(eq(problems.leetcodeSlug, leetcodeSlug)).limit(1)
  if (!problem) return c.json({ error: 'No PrepArena problem mapped to this slug' }, 404)

  const result = await recordSolve(db, c.env, c.get('userId'), problem, {})
  return c.json({ success: true, problemId: problem.id, title: problem.title, xpGained: result.xpGained })
})

export default router
