/**
 * popup.ts — popup page script.
 *
 * Persists token, API base URL, and enabled flag to chrome.storage.local.
 * The token is never logged or displayed after initial paste (field uses
 * type="password"). The only time the plaintext is visible is when the
 * user pastes it — then they can dismiss the popup.
 */

import { APP_URL, DEFAULT_API_BASE, loadSettings, normaliseApiBase } from '../config'

function $<T extends HTMLElement>(id: string): T {
  return document.getElementById(id) as T
}

function setStatus(msg: string, cls: '' | 'ok' | 'error' = ''): void {
  const el = $('status')
  el.textContent = msg
  el.className = cls
}

async function showSettings(): Promise<void> {
  const { apiBase, token, enabled } = await loadSettings()

  $<HTMLInputElement>('apiBase').value = apiBase
  // Show a placeholder bullet string when a token is stored, not the real value
  if (token) $<HTMLInputElement>('token').placeholder = '••••••••  (token saved — paste to replace)'
  $<HTMLInputElement>('enabled').checked = enabled
}

async function saveSettings(): Promise<void> {
  const toSave: Record<string, unknown> = {
    apiBase: normaliseApiBase($<HTMLInputElement>('apiBase').value),
    enabled: $<HTMLInputElement>('enabled').checked,
  }

  // Only overwrite the stored token when the user actually typed/pasted one
  const tokenInput = $<HTMLInputElement>('token').value.trim()
  if (tokenInput.length > 0) toSave['token'] = tokenInput

  await chrome.storage.local.set(toSave)
}

async function testConnection(): Promise<void> {
  const button = $<HTMLButtonElement>('test')
  setStatus('Testing…')
  button.disabled = true

  try {
    await saveSettings()
    const { apiBase, token } = await loadSettings()

    if (!token) {
      setStatus('No token saved — paste your PrepArena token and save first.', 'error')
      return
    }

    const res = await fetch(`${apiBase}/api/extension/me`, {
      headers: { Authorization: `Bearer ${token}` },
    }).catch(() => null)

    if (!res) {
      setStatus(`✗ Can't reach ${apiBase} — is "npm run dev" running?`, 'error')
    } else if (res.ok) {
      const body = (await res.json()) as { username?: string; leetcodeUsername?: string | null }
      const linked = body.leetcodeUsername ? ` · LeetCode: @${body.leetcodeUsername}` : ''
      setStatus(`✓ Connected as @${body.username ?? '?'}${linked}`, 'ok')
    } else if (res.status === 401 || res.status === 403) {
      setStatus('✗ Token rejected — generate a new one in PrepArena → Profile.', 'error')
    } else {
      setStatus(`✗ Server error (HTTP ${res.status})`, 'error')
    }
  } finally {
    button.disabled = false
  }
}

// ── Wire up ──────────────────────────────────────────────────────────────────

document.addEventListener('DOMContentLoaded', () => {
  $<HTMLInputElement>('apiBase').placeholder = DEFAULT_API_BASE
  $<HTMLAnchorElement>('profileLink').href = `${APP_URL}/profile`
  void showSettings()

  $<HTMLButtonElement>('save').addEventListener('click', async () => {
    await saveSettings()
    setStatus('Saved ✓', 'ok')
    setTimeout(() => setStatus(''), 1500)
  })

  $<HTMLButtonElement>('test').addEventListener('click', () => void testConnection())

  // Auto-save on enabled toggle change
  $<HTMLInputElement>('enabled').addEventListener('change', () => void saveSettings())
})
