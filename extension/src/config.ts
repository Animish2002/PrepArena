/**
 * Settings shared by the background worker and the popup.
 * PrepArena runs locally: API on :8787 (wrangler dev), web app on :5173 (vite).
 */

export const DEFAULT_API_BASE = 'http://localhost:8787'
export const APP_URL = 'http://localhost:5173'

// Earlier builds defaulted to the hosted site, whose domain has expired.
// A stored value pointing there is treated as "not set".
const RETIRED_API_BASES = ['https://prep-arena.animishchopade.in']

export interface Settings {
  apiBase: string
  token: string | undefined
  enabled: boolean
}

export function normaliseApiBase(value: string | undefined): string {
  const trimmed = (value ?? '').trim().replace(/\/+$/, '')
  return trimmed && !RETIRED_API_BASES.includes(trimmed) ? trimmed : DEFAULT_API_BASE
}

export async function loadSettings(): Promise<Settings> {
  const stored = await chrome.storage.local.get(['apiBase', 'token', 'enabled'])
  return {
    apiBase: normaliseApiBase(stored['apiBase'] as string | undefined),
    token: (stored['token'] as string | undefined) || undefined,
    // Enabled unless the user switched it off in the popup
    enabled: stored['enabled'] !== false,
  }
}
