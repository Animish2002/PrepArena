import { useState, type FormEvent } from 'react'
import { IconLock, IconLoader2, IconEye, IconEyeOff, IconShieldCheck } from '@tabler/icons-react'
import api, { apiErrorMessage } from '../../lib/api'
import { useAuthStore } from '../../store/authStore'
import { feedback } from '../../store/feedbackStore'

/** Rough strength meter: length + character variety. */
function strength(p: string) {
  let s = 0
  if (p.length >= 8) s++
  if (p.length >= 12) s++
  if (/[a-z]/.test(p) && /[A-Z]/.test(p)) s++
  if (/\d/.test(p)) s++
  if (/[^A-Za-z0-9]/.test(p)) s++
  return Math.min(4, s)
}
const STRENGTH = [
  { label: 'Too weak', cls: 'bg-red-500' },
  { label: 'Weak', cls: 'bg-orange-500' },
  { label: 'Okay', cls: 'bg-amber-400' },
  { label: 'Good', cls: 'bg-emerald-400' },
  { label: 'Strong', cls: 'bg-emerald-500' },
]

/** Profile card to set (Google-only accounts) or change the sign-in password. */
export default function PasswordSettings() {
  const user = useAuthStore((s) => s.user)
  const fetchMe = useAuthStore((s) => s.fetchMe)
  const hasPassword = !!user?.hasPassword
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [confirm, setConfirm] = useState('')
  const [show, setShow] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const s = strength(next)
  const mismatch = confirm.length > 0 && confirm !== next

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (mismatch) return
    setBusy(true)
    setError(null)
    try {
      await api.put('/auth/password', { currentPassword: hasPassword ? current : undefined, newPassword: next })
      setCurrent('')
      setNext('')
      setConfirm('')
      feedback.push({
        tone: 'win',
        title: hasPassword ? 'Password changed' : 'Password set',
        detail: 'You can now sign in with your email and this password.',
        duration: 4000,
      })
      await fetchMe()
    } catch (err) {
      const msg = apiErrorMessage(err, 'Could not update the password')
      setError(msg)
      feedback.push({ tone: 'fail', title: 'Password not changed', detail: msg, duration: 4500 })
    } finally {
      setBusy(false)
    }
  }

  const field =
    'w-full px-3 py-2 text-sm rounded-xl border bg-(--color-bg) outline-none focus:border-(--color-accent) focus:ring-2 focus:ring-(--color-accent)/15'

  return (
    <div className="bg-(--color-surface) border border-(--color-border) rounded-2xl p-6 space-y-4">
      <div className="flex items-center gap-2">
        <IconLock size={16} className="text-(--color-accent)" />
        <h2 className="text-sm font-semibold text-(--color-text-primary)">Password</h2>
        {hasPassword && (
          <span className="ml-auto flex items-center gap-1 text-[11px] font-medium text-emerald-500">
            <IconShieldCheck size={13} /> Email sign-in enabled
          </span>
        )}
      </div>
      <p className="text-xs text-(--color-text-secondary) leading-relaxed">
        {hasPassword
          ? 'Change the password you use with your email on the sign-in page. Google sign-in keeps working too.'
          : 'Set a password to sign in with your email as well as Google.'}
      </p>
      <form onSubmit={submit} className="space-y-2.5 max-w-sm">
        {hasPassword && (
          <input
            type={show ? 'text' : 'password'}
            autoComplete="current-password"
            required
            value={current}
            onChange={(e) => setCurrent(e.target.value)}
            placeholder="Current password"
            aria-label="Current password"
            className={field}
          />
        )}
        <div className="relative">
          <input
            type={show ? 'text' : 'password'}
            autoComplete="new-password"
            required
            minLength={8}
            value={next}
            onChange={(e) => setNext(e.target.value)}
            placeholder="New password (8+ chars, letters and a number)"
            aria-label="New password"
            className={`${field} pr-10`}
          />
          <button
            type="button"
            onClick={() => setShow((v) => !v)}
            aria-label={show ? 'Hide passwords' : 'Show passwords'}
            className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-(--color-text-secondary) hover:text-(--color-text-primary)"
          >
            {show ? <IconEyeOff size={15} /> : <IconEye size={15} />}
          </button>
        </div>
        {next && (
          <div className="flex items-center gap-2">
            <div className="flex-1 grid grid-cols-4 gap-1">
              {[0, 1, 2, 3].map((i) => (
                <span
                  key={i}
                  className={`h-1 rounded-full transition-colors duration-300 ${i < s ? STRENGTH[s].cls : 'bg-(--color-border)'}`}
                />
              ))}
            </div>
            <span className="text-[11px] text-(--color-text-secondary) w-14 text-right">{STRENGTH[s].label}</span>
          </div>
        )}
        <input
          type={show ? 'text' : 'password'}
          autoComplete="new-password"
          required
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          placeholder="Confirm new password"
          aria-label="Confirm new password"
          className={`${field} ${mismatch ? 'border-red-500/60' : ''}`}
        />
        {mismatch && <p className="text-xs text-red-500">Passwords don’t match</p>}
        {error && <p className="text-xs text-red-500">{error}</p>}
        <button
          type="submit"
          disabled={busy || mismatch || !next}
          className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-(--color-accent) text-white text-sm font-semibold hover:opacity-90 disabled:opacity-50"
        >
          {busy && <IconLoader2 size={14} className="animate-spin" />}
          {hasPassword ? 'Change password' : 'Set password'}
        </button>
      </form>
    </div>
  )
}
