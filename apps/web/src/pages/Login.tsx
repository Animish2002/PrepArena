import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { IconSun, IconMoon, IconLoader2, IconEye, IconEyeOff, IconLock, IconMail } from '@tabler/icons-react'
import { useTheme } from '../context/ThemeContext'
import api, { API_URL, apiErrorMessage } from '../lib/api'
import { useAuthStore } from '../store/authStore'

/** Email + password sign-in (POST /auth/login). Shakes on a wrong password. */
function PasswordLoginForm() {
  const navigate = useNavigate()
  const loginWithToken = useAuthStore((s) => s.loginWithToken)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [show, setShow] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [shakeKey, setShakeKey] = useState(0)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setSubmitting(true)
    setError(null)
    try {
      const { data } = await api.post<{ token: string }>('/auth/login', { email, password })
      await loginWithToken(data.token)
      const pending = sessionStorage.getItem('pending_join_token')
      navigate(pending ? `/join/${pending}` : '/dashboard', { replace: true })
    } catch (err) {
      setError(apiErrorMessage(err, 'Could not sign in'))
      setShakeKey((k) => k + 1)
      setPassword('')
      setSubmitting(false)
    }
  }

  const field =
    'w-full pl-9 pr-3 py-2.5 text-sm rounded-xl border bg-(--color-bg) outline-none transition-colors focus:border-(--color-accent) focus:ring-2 focus:ring-(--color-accent)/15'

  return (
    <form key={shakeKey} onSubmit={submit} className={`space-y-2.5 ${shakeKey ? 'pa-shake' : ''}`}>
      <div className="relative">
        <IconMail size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-(--color-text-secondary)" />
        <input
          type="email"
          required
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="Email"
          aria-label="Email"
          className={`${field} ${error ? 'border-red-500/60' : ''}`}
        />
      </div>
      <div className="relative">
        <IconLock size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-(--color-text-secondary)" />
        <input
          type={show ? 'text' : 'password'}
          required
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Password"
          aria-label="Password"
          className={`${field} pr-10 ${error ? 'border-red-500/60' : ''}`}
        />
        <button
          type="button"
          onClick={() => setShow((v) => !v)}
          aria-label={show ? 'Hide password' : 'Show password'}
          className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-(--color-text-secondary) hover:text-(--color-text-primary)"
        >
          {show ? <IconEyeOff size={16} /> : <IconEye size={16} />}
        </button>
      </div>
      <button
        type="submit"
        disabled={submitting}
        className="flex items-center justify-center gap-2 w-full px-4 py-2.5 rounded-xl bg-linear-to-r from-(--color-accent) to-cyan-500 text-white text-sm font-semibold shadow-[0_8px_24px_-10px_rgba(99,102,241,0.8)] hover:opacity-95 transition-opacity active:scale-[0.98] disabled:opacity-60"
      >
        {submitting && <IconLoader2 size={16} className="animate-spin" />}
        Sign in
      </button>
      {error && (
        <p role="alert" className="text-xs text-red-500">
          {error}
        </p>
      )}
    </form>
  )
}

/** Local sign-in by email. Rendered only by the Vite dev server; the API accepts it only in development. */
function DevLoginForm() {
  const navigate = useNavigate()
  const loginWithToken = useAuthStore((s) => s.loginWithToken)
  const [email, setEmail] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setSubmitting(true)
    setError(null)
    try {
      const { data } = await api.post<{ token: string }>('/auth/dev-login', { email })
      await loginWithToken(data.token)
      navigate('/dashboard', { replace: true })
    } catch (err) {
      setError(apiErrorMessage(err, 'Dev login failed — is ENVIRONMENT=development set in apps/api/.dev.vars?'))
      setSubmitting(false)
    }
  }

  return (
    <form onSubmit={submit} className="space-y-2">
      <input
        type="email"
        required
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        placeholder="you@example.com"
        aria-label="Email"
        className="w-full px-3 py-2.5 text-sm rounded-xl border outline-none focus:border-(--color-accent)"
      />
      <button
        type="submit"
        disabled={submitting}
        className="flex items-center justify-center gap-2 w-full px-4 py-2.5 rounded-xl bg-(--color-accent) text-white text-sm font-semibold hover:opacity-90 transition-opacity disabled:opacity-50"
      >
        {submitting && <IconLoader2 size={16} className="animate-spin" />}
        Continue locally
      </button>
      {error && <p className="text-xs text-red-500">{error}</p>}
    </form>
  )
}

export default function LoginPage() {
  const { theme, toggleTheme } = useTheme()

  return (
    <div className="min-h-screen flex items-center justify-center bg-(--color-bg) p-4">
      <button
        onClick={toggleTheme}
        aria-label="Toggle theme"
        className="fixed top-4 right-4 p-2 rounded-lg text-(--color-text-secondary) hover:bg-(--color-surface) hover:text-(--color-text-primary) transition-colors"
      >
        {theme === 'dark' ? <IconSun size={18} /> : <IconMoon size={18} />}
      </button>

      <div className="w-full max-w-sm">
        <div className="bg-(--color-surface) border border-(--color-border) rounded-2xl p-8 shadow-2xl">
          <div className="flex flex-col items-center gap-4 mb-8">
            <div className="flex items-center gap-2.5">
              <img src="/assets/PrepArena_favicon.png" alt="" className="w-9 h-9 object-contain" />
              <span className="text-2xl font-bold tracking-tight text-(--color-text-primary)">
                Prep<span className="text-(--color-accent)">Arena</span>
              </span>
            </div>
            <p className="text-sm text-(--color-text-secondary)">
              Track your DSA journey with friends
            </p>
          </div>

          <div className="flex items-center gap-3 mb-6">
            <div className="flex-1 h-px bg-(--color-border)" />
            <span className="text-xs text-(--color-text-secondary)">get started</span>
            <div className="flex-1 h-px bg-(--color-border)" />
          </div>

          {import.meta.env.DEV && (
            <>
              <DevLoginForm />
              <div className="flex items-center gap-3 my-4">
                <div className="flex-1 h-px bg-(--color-border)" />
                <span className="text-xs text-(--color-text-secondary)">or</span>
                <div className="flex-1 h-px bg-(--color-border)" />
              </div>
            </>
          )}

          <PasswordLoginForm />
          <div className="flex items-center gap-3 my-4">
            <div className="flex-1 h-px bg-(--color-border)" />
            <span className="text-xs text-(--color-text-secondary)">or</span>
            <div className="flex-1 h-px bg-(--color-border)" />
          </div>

          <a
            href={`${API_URL}/auth/google`}
            className="flex items-center justify-center gap-3 w-full px-4 py-2.5 rounded-xl border border-(--color-border) bg-(--color-bg) text-(--color-text-primary) text-sm font-medium hover:bg-(--color-surface) hover:border-(--color-text-secondary) transition-all active:scale-[0.98]"
          >
            <GoogleIcon />
            Continue with Google
          </a>

          <p className="text-center text-xs text-(--color-text-secondary) mt-6 leading-relaxed">
            By continuing, you agree to our Terms of Service and Privacy Policy
          </p>
        </div>

        <p className="text-center text-xs text-(--color-text-secondary) mt-5">
          PrepArena &copy; {new Date().getFullYear()}
        </p>
      </div>
    </div>
  )
}

function GoogleIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden>
      <path d="M17.64 9.205c0-.639-.057-1.252-.164-1.841H9v3.481h4.844a4.14 4.14 0 01-1.796 2.716v2.259h2.908c1.702-1.567 2.684-3.875 2.684-6.615z" fill="#4285F4" />
      <path d="M9 18c2.43 0 4.467-.806 5.956-2.18l-2.908-2.259c-.806.54-1.837.86-3.048.86-2.344 0-4.328-1.584-5.036-3.711H.957v2.332A8.997 8.997 0 009 18z" fill="#34A853" />
      <path d="M3.964 10.71A5.41 5.41 0 013.682 9c0-.593.102-1.17.282-1.71V4.958H.957A8.996 8.996 0 000 9c0 1.452.348 2.827.957 4.042l3.007-2.332z" fill="#FBBC05" />
      <path d="M9 3.58c1.321 0 2.508.454 3.44 1.345l2.582-2.58C13.463.891 11.426 0 9 0A8.997 8.997 0 00.957 4.958L3.964 7.29C4.672 5.163 6.656 3.58 9 3.58z" fill="#EA4335" />
    </svg>
  )
}
