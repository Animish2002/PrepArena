/**
 * background.ts — MV3 service worker.
 *
 * Receives SOLVED messages from content scripts and calls the
 * PrepArena API to mark the problem complete.
 *
 * Uses in-memory debouncing to suppress the multiple check-requests
 * LeetCode fires per submission. The map resets if the service worker
 * is terminated and restarted, but that window is wide enough that
 * duplicate calls within the same submission cycle are never split
 * across a restart.
 */

import { APP_URL, loadSettings } from './config'

const DEBOUNCE_MS = 6_000 // LeetCode fires several checks per submission

// slug → timestamp of last handled event
const recentlySeen = new Map<string, number>()

// ── Message listener ─────────────────────────────────────────────────────────

chrome.runtime.onMessage.addListener((message: unknown) => {
  if (!isSOLVED(message)) return
  const { slug } = message

  // Debounce: ignore duplicate slugs within the debounce window
  const last = recentlySeen.get(slug)
  if (last !== undefined && Date.now() - last < DEBOUNCE_MS) return

  recentlySeen.set(slug, Date.now())

  // Clean up stale entries so the Map doesn't grow unboundedly
  const cutoff = Date.now() - DEBOUNCE_MS * 3
  for (const [k, t] of recentlySeen) {
    if (t < cutoff) recentlySeen.delete(k)
  }

  // Fire-and-forget — errors are handled inside
  void handleSolved(slug)
})

function isSOLVED(msg: unknown): msg is { type: 'SOLVED'; slug: string } {
  return (
    typeof msg === 'object' &&
    msg !== null &&
    (msg as Record<string, unknown>)['type'] === 'SOLVED' &&
    typeof (msg as Record<string, unknown>)['slug'] === 'string'
  )
}

// ── Core handler ─────────────────────────────────────────────────────────────

async function handleSolved(slug: string): Promise<void> {
  const { apiBase, token, enabled } = await loadSettings()
  if (!enabled) return

  if (!token) {
    notify('preparena-setup', 'PrepArena: setup needed', 'Open the extension popup and add your API token.')
    return
  }

  let res: Response
  try {
    res = await fetch(`${apiBase}/api/progress/complete`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ leetcodeSlug: slug }),
    })
  } catch {
    // Most likely the local API isn't running
    notify('preparena-offline', 'PrepArena: API not reachable', `Start it with "npm run dev" (expected at ${apiBase}).`)
    return
  }

  if (res.ok) {
    const body = (await res.json().catch(() => ({}))) as { title?: string; xpGained?: number }
    const xp = body.xpGained ? ` (+${body.xpGained} XP)` : ''
    notify(`preparena-ok-${slug}`, 'PrepArena ✓', `"${body.title ?? slug}" marked as solved${xp}`)
    return
  }

  if (res.status === 401 || res.status === 403) {
    notify('preparena-auth', 'PrepArena: token rejected', `Generate a new token in ${APP_URL}/profile.`)
    return
  }

  // 404: problem not in PrepArena's question bank — expected and silent
  if (res.status !== 404) {
    notify('preparena-error', 'PrepArena: sync failed', `"${slug}" could not be saved (HTTP ${res.status}).`)
  }
}

// ── Notification helper ───────────────────────────────────────────────────────

function notify(id: string, title: string, message: string): void {
  chrome.notifications.create(id, {
    type: 'basic',
    iconUrl: 'icons/icon48.png',
    title,
    message,
  })
}
