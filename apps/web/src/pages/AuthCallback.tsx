import { useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuthStore } from '../store/authStore'

export default function AuthCallback() {
  const navigate = useNavigate()
  const loginWithToken = useAuthStore((s) => s.loginWithToken)

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const token = params.get('token')

    if (token) {
      loginWithToken(token).finally(() => navigate('/dashboard', { replace: true }))
    } else {
      console.warn('[AuthCallback] no token in URL')
      navigate('/login', { replace: true })
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="min-h-screen flex items-center justify-center bg-(--color-bg)">
      <div className="w-5 h-5 rounded-full border-2 border-(--color-accent) border-t-transparent animate-spin" />
    </div>
  )
}
