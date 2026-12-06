import axios from 'axios'

export const API_URL = import.meta.env.VITE_API_URL as string
export const TOKEN_KEY = 'preParena_token'

export function authHeaders(): Record<string, string> {
  const token = localStorage.getItem(TOKEN_KEY)
  return token ? { Authorization: `Bearer ${token}` } : {}
}

const api = axios.create({
  baseURL: API_URL,
  withCredentials: true,
})

api.interceptors.request.use((config) => {
  Object.assign(config.headers, authHeaders())
  return config
})

api.interceptors.response.use(
  (response) => response,
  (error) => {
    const publicPaths = ['/', '/login']
    const isPublic =
      publicPaths.includes(window.location.pathname) ||
      window.location.pathname.startsWith('/join/')
    if (error.response?.status === 401 && !isPublic) {
      localStorage.removeItem(TOKEN_KEY)
      window.location.href = '/login'
    }
    return Promise.reject(error)
  },
)

/** Pulls the API's `{ error }` message out of an axios failure. */
export function apiErrorMessage(err: unknown, fallback = 'Something went wrong'): string {
  if (axios.isAxiosError<{ error?: string }>(err)) return err.response?.data?.error ?? fallback
  return fallback
}

export default api
