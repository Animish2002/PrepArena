export interface Env {
  DB: D1Database
  KV: KVNamespace
  R2: R2Bucket
  // R2 bucket 'system-design-arpit-bhayani' — library videos and notes
  MEDIA: R2Bucket
  JWT_SECRET: string
  GOOGLE_CLIENT_ID: string
  GOOGLE_CLIENT_SECRET: string
  GOOGLE_REDIRECT_URI: string
  FRONTEND_URL: string
  WORKER_URL: string
  INTERNAL_SECRET: string
  ADMIN_KEY: string
  INTERNAL_KEY: string
  // Optional: video import is disabled without it
  YOUTUBE_API_KEY?: string
  // 'development' enables local-only conveniences such as /auth/dev-login
  ENVIRONMENT?: string
  // Comma-separated emails allowed to manage the library (secret)
  ADMIN_EMAILS?: string
  // Optional Cloudflare API token with "Account Analytics: Read" — lets the
  // storage meter include R2 buckets this Worker isn't bound to (secret)
  CF_API_TOKEN?: string
  CF_ACCOUNT_ID?: string
  // R2 free tier guard (bytes, as strings because they are [vars])
  STORAGE_LIMIT_BYTES?: string
  STORAGE_RESERVE_BYTES?: string
  USER_FEED: DurableObjectNamespace
  BATTLE_ROOM: DurableObjectNamespace
  CHAT_ROOM: DurableObjectNamespace
}

export interface Variables {
  userId: string
}

export type AppEnv = {
  Bindings: Env
  Variables: Variables
}
