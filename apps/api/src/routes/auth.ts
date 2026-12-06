import { Hono } from 'hono'
import { getCookie, setCookie, deleteCookie } from 'hono/cookie'
import { SignJWT } from 'jose'
import { eq, sql } from 'drizzle-orm'
import { getDb } from '../db'
import { users, userRatings } from '../db/schema'
import { z } from 'zod'
import { authMiddleware } from '../middleware/auth'
import { validate } from '../lib/validate'
import type { AppEnv } from '../types/env'
import { isAdminEmail } from '../middleware/admin'
import { getDummyHash, hashPassword, verifyPassword } from '../lib/password'

const auth = new Hono<AppEnv>()

// ─── Helpers ──────────────────────────────────────────────────────────────────

type GoogleUser = {
  id: string
  email: string
  name: string
  picture: string
  verified_email: boolean
}

function slugifyName(name: string): string {
  const slug = name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
  return slug || 'user'
}

async function resolveUsername(db: ReturnType<typeof getDb>, base: string): Promise<string> {
  const taken = await db.select({ username: users.username }).from(users).where(eq(users.username, base)).limit(1)
  if (taken.length === 0) return base

  for (let i = 0; i < 10; i++) {
    const candidate = `${base}-${String(Math.floor(1000 + Math.random() * 9000))}`
    const rows = await db.select({ username: users.username }).from(users).where(eq(users.username, candidate)).limit(1)
    if (rows.length === 0) return candidate
  }

  return `${base}-${Date.now()}`
}

async function signJwt(secret: string, payload: { sub: string; email: string; username: string }): Promise<string> {
  return new SignJWT(payload)
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('7d')
    .sign(new TextEncoder().encode(secret))
}

/** Returns the user with this email, creating it (plus its rating row) on first sign-in. */
async function findOrCreateUser(
  db: ReturnType<typeof getDb>,
  profile: { email: string; name: string; avatarUrl: string | null },
): Promise<{ id: string; username: string }> {
  const [existing] = await db
    .select({ id: users.id, username: users.username })
    .from(users)
    .where(eq(users.email, profile.email))
    .limit(1)

  if (existing) {
    // Refresh avatar in case it changed (only when the identity provider supplies one)
    if (profile.avatarUrl) {
      await db.update(users).set({ avatarUrl: profile.avatarUrl }).where(eq(users.id, existing.id))
    }
    return existing
  }

  const id = crypto.randomUUID()
  const username = await resolveUsername(db, slugifyName(profile.name))
  await db.insert(users).values({ id, username, createdAt: Date.now(), ...profile })
  await db.insert(userRatings).values({ userId: id, rating: 1200, battlesWon: 0, battlesLost: 0 })
  return { id, username }
}

function setSessionCookie(c: Parameters<typeof setCookie>[0], token: string) {
  setCookie(c, 'preParena_session', token, {
    httpOnly: true,
    sameSite: 'Lax',
    secure: true,
    domain: '.animishchopade.in',
    path: '/',
    maxAge: 60 * 60 * 24 * 7, // 7 days
  })
}

// ─── GET /auth/google ─────────────────────────────────────────────────────────

auth.get('/google', async (c) => {
  const state = crypto.randomUUID()
  await c.env.KV.put(`oauth_state:${state}`, '1', { expirationTtl: 600 })

  const params = new URLSearchParams({
    client_id: c.env.GOOGLE_CLIENT_ID,
    redirect_uri: c.env.GOOGLE_REDIRECT_URI,
    response_type: 'code',
    scope: 'email profile',
    state,
    access_type: 'offline',
    prompt: 'select_account',
  })

  return c.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params}`)
})

// ─── GET /auth/google/callback ────────────────────────────────────────────────

auth.get('/google/callback', async (c) => {
  const code = c.req.query('code')
  const state = c.req.query('state')
  const oauthError = c.req.query('error')

  if (oauthError) {
    return c.redirect(`${c.env.FRONTEND_URL}/login?error=oauth_denied`)
  }

  if (!code || !state) {
    return c.redirect(`${c.env.FRONTEND_URL}/login?error=missing_params`)
  }

  // ── CSRF: verify state from KV ──────────────────────────────────────────
  const storedState = await c.env.KV.get(`oauth_state:${state}`)
  if (!storedState) {
    return c.redirect(`${c.env.FRONTEND_URL}/login?error=invalid_state`)
  }
  await c.env.KV.delete(`oauth_state:${state}`)

  // ── Exchange code for tokens ────────────────────────────────────────────
  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: c.env.GOOGLE_CLIENT_ID,
      client_secret: c.env.GOOGLE_CLIENT_SECRET,
      redirect_uri: c.env.GOOGLE_REDIRECT_URI,
      grant_type: 'authorization_code',
    }),
  })

  if (!tokenRes.ok) {
    return c.redirect(`${c.env.FRONTEND_URL}/login?error=token_exchange_failed`)
  }

  const tokenData = (await tokenRes.json()) as { access_token?: string }

  if (!tokenData.access_token) {
    return c.redirect(`${c.env.FRONTEND_URL}/login?error=no_access_token`)
  }

  // ── Fetch Google user profile ───────────────────────────────────────────
  const profileRes = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
    headers: { Authorization: `Bearer ${tokenData.access_token}` },
  })

  if (!profileRes.ok) {
    return c.redirect(`${c.env.FRONTEND_URL}/login?error=profile_fetch_failed`)
  }

  const googleUser = (await profileRes.json()) as GoogleUser

  // ── Upsert user ─────────────────────────────────────────────────────────
  const { id: userId, username } = await findOrCreateUser(getDb(c.env), {
    email: googleUser.email,
    name: googleUser.name,
    avatarUrl: googleUser.picture,
  })

  // ── Issue token — pass in URL so cross-domain cookies are not needed ───
  const token = await signJwt(c.env.JWT_SECRET, { sub: userId, email: googleUser.email, username })
  setSessionCookie(c, token) // keep cookie as fallback for same-domain setups

  return c.redirect(`${c.env.FRONTEND_URL}/auth/callback?token=${token}`)
})

// ─── POST /auth/dev-login ─────────────────────────────────────────────────────
// Local-only sign-in by email, so the app is usable without a Google OAuth
// client. Only exists when .dev.vars sets ENVIRONMENT=development.

const devLoginSchema = z.object({
  email: z.email().max(254),
  name: z.string().trim().min(1).max(80).optional(),
})

auth.post('/dev-login', validate('json', devLoginSchema), async (c) => {
  if (c.env.ENVIRONMENT !== 'development') return c.notFound()

  const { email, name } = c.req.valid('json')
  const user = await findOrCreateUser(getDb(c.env), {
    email,
    name: name ?? email.split('@')[0],
    avatarUrl: null,
  })
  const token = await signJwt(c.env.JWT_SECRET, { sub: user.id, email, username: user.username })
  return c.json({ token })
})

// ─── POST /auth/login — email + password ──────────────────────────────────────
// Same session token as Google sign-in. 5 failures lock an email for 15 min;
// the error never says whether the email exists.

const MAX_LOGIN_FAILURES = 5
const LOGIN_LOCK_SECONDS = 15 * 60

const loginSchema = z.object({
  email: z.email().max(254),
  password: z.string().min(1).max(128),
})

auth.post('/login', validate('json', loginSchema), async (c) => {
  const { email, password } = c.req.valid('json')
  const normalized = email.trim().toLowerCase()
  const failKey = `login_fail:${normalized}`

  const failures = Number((await c.env.KV.get(failKey)) ?? 0)
  if (failures >= MAX_LOGIN_FAILURES) {
    return c.json({ error: 'Too many failed attempts. Try again in 15 minutes or continue with Google.' }, 429)
  }

  const db = getDb(c.env)
  const [user] = await db
    .select({ id: users.id, email: users.email, username: users.username, passwordHash: users.passwordHash })
    .from(users)
    .where(sql`lower(${users.email}) = ${normalized}`)
    .limit(1)

  // Always run one verification so response time doesn't reveal unknown emails
  const ok = await verifyPassword(password, user?.passwordHash ?? (await getDummyHash()))
  if (!user || !user.passwordHash || !ok) {
    await c.env.KV.put(failKey, String(failures + 1), { expirationTtl: LOGIN_LOCK_SECONDS })
    const left = MAX_LOGIN_FAILURES - failures - 1
    return c.json(
      { error: left > 0 ? `Wrong email or password. ${left} attempt${left === 1 ? '' : 's'} left.` : 'Wrong email or password. Locked for 15 minutes.' },
      401,
    )
  }

  await c.env.KV.delete(failKey)
  const token = await signJwt(c.env.JWT_SECRET, { sub: user.id, email: user.email, username: user.username })
  setSessionCookie(c, token)
  return c.json({ token })
})

// ─── PUT /auth/password — set or change your password ─────────────────────────

const passwordSchema = z.object({
  currentPassword: z.string().max(128).optional(),
  newPassword: z
    .string()
    .min(8, 'Use at least 8 characters')
    .max(128)
    .refine((p) => /[A-Za-z]/.test(p) && /\d/.test(p), 'Use letters and at least one number'),
})

auth.put('/password', authMiddleware, validate('json', passwordSchema), async (c) => {
  const { currentPassword, newPassword } = c.req.valid('json')
  const db = getDb(c.env)
  const [user] = await db
    .select({ passwordHash: users.passwordHash })
    .from(users)
    .where(eq(users.id, c.get('userId')))
    .limit(1)
  if (!user) return c.json({ error: 'User not found' }, 404)

  // Changing an existing password needs the current one
  if (user.passwordHash && !(await verifyPassword(currentPassword ?? '', user.passwordHash))) {
    return c.json({ error: 'Current password is wrong' }, 403)
  }
  if (currentPassword && currentPassword === newPassword) {
    return c.json({ error: 'Pick a password different from the current one' }, 400)
  }

  await db
    .update(users)
    .set({ passwordHash: await hashPassword(newPassword), passwordUpdatedAt: Date.now() })
    .where(eq(users.id, c.get('userId')))
  return c.json({ ok: true })
})

// ─── GET /auth/me ─────────────────────────────────────────────────────────────

auth.get('/me', authMiddleware, async (c) => {
  const userId = c.get('userId')
  const db = getDb(c.env)

  const [user] = await db
    .select({
      id: users.id,
      email: users.email,
      name: users.name,
      username: users.username,
      avatarUrl: users.avatarUrl,
      createdAt: users.createdAt,
      passwordHash: users.passwordHash,
    })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1)

  if (!user) {
    return c.json({ error: 'User not found' }, 404)
  }

  const { passwordHash, ...profile } = user
  return c.json({ user: { ...profile, hasPassword: !!passwordHash, isAdmin: isAdminEmail(c.env, user.email) } })
})

// ─── POST /auth/logout ────────────────────────────────────────────────────────

auth.post('/logout', (c) => {
  deleteCookie(c, 'preParena_session', {
    httpOnly: true,
    sameSite: 'Lax',
    secure: true,
    domain: '.animishchopade.in',
    path: '/',
  })
  return c.json({ success: true })
})

export default auth
