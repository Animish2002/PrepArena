import type { MiddlewareHandler } from 'hono'
import { eq } from 'drizzle-orm'
import { getDb } from '../db'
import { users } from '../db/schema'
import type { AppEnv, Env } from '../types/env'

export function isAdminEmail(env: Pick<Env, 'ADMIN_EMAILS'>, email: string | null | undefined): boolean {
  if (!email || !env.ADMIN_EMAILS) return false
  const admins = env.ADMIN_EMAILS.split(',').map((e) => e.trim().toLowerCase()).filter(Boolean)
  return admins.includes(email.toLowerCase())
}

// Must run after authMiddleware. Admins are listed in the ADMIN_EMAILS secret.
export const adminMiddleware: MiddlewareHandler<AppEnv> = async (c, next) => {
  const [user] = await getDb(c.env)
    .select({ email: users.email })
    .from(users)
    .where(eq(users.id, c.get('userId')))
    .limit(1)
  if (!isAdminEmail(c.env, user?.email)) return c.json({ error: 'Forbidden' }, 403)
  await next()
}
