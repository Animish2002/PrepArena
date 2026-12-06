// YouTube Data API v3 client.
//
// Only the cheap 1-unit endpoints are used (playlists, playlistItems, videos —
// each returns up to 50 rows per call). search.list (100 units) is avoided on
// purpose. A 100-video playlist costs ~5 units of the 10,000/day free quota.

import { singleVideoEntryId, singleVideoIdOf, type VideoAvailability } from '@preParena/shared'

const API_BASE = 'https://www.googleapis.com/youtube/v3'
const PAGE_SIZE = 50
// Hard cap so one oversized playlist can't drain the daily quota
export const MAX_PLAYLIST_ITEMS = 500

export interface PlaylistMeta {
  id: string
  channelId: string
  channelTitle: string
  title: string
  description: string | null
  thumbnailUrl: string | null
}

export interface VideoMeta {
  id: string
  channelId: string | null
  title: string
  durationSeconds: number
  thumbnailUrl: string | null
  availability: VideoAvailability
}

export interface PlaylistSnapshot {
  playlist: PlaylistMeta
  // In playlist order; duplicates removed (first occurrence wins)
  videos: VideoMeta[]
}

export class YouTubeApiError extends Error {
  constructor(
    message: string,
    readonly status: 400 | 404 | 429 | 502,
  ) {
    super(message)
  }
}

// ─── Raw API shapes (only the fields we request) ─────────────────────────────

type Thumbnails = Partial<Record<'default' | 'medium' | 'high', { url: string }>>

interface RawPlaylist {
  id: string
  snippet: { title: string; description?: string; channelId: string; channelTitle: string; thumbnails?: Thumbnails }
}

export interface RawPlaylistItem {
  snippet: { title: string; thumbnails?: Thumbnails }
  contentDetails: { videoId: string }
}

export interface RawVideo {
  id: string
  snippet: { title: string; channelId: string; channelTitle: string; thumbnails?: Thumbnails }
  contentDetails: { duration: string }
  status: { embeddable: boolean }
}

interface ListResponse<T> {
  items?: T[]
  nextPageToken?: string
}

// ─── Pure helpers ─────────────────────────────────────────────────────────────

const PLAYLIST_ID_PATTERN = /^[A-Za-z0-9_-]{12,64}$/
const VIDEO_ID_PATTERN = /^[A-Za-z0-9_-]{11}$/
const YOUTUBE_HOSTS = ['youtube.com', 'youtu.be', 'youtube-nocookie.com']
/** Path forms that carry a video id: /shorts/ID, /embed/ID, /live/ID, /v/ID */
const VIDEO_PATH_PREFIXES = ['shorts', 'embed', 'live', 'v']

export type YouTubeLink = { kind: 'playlist' | 'video'; id: string }

/**
 * Accepts any youtube.com / youtu.be link, or a bare playlist / video id.
 * A link carrying both a video and a playlist resolves to the playlist —
 * except auto-generated "Mix" lists (RD…), which the API can't read.
 */
export function parseYouTubeLink(input: string): YouTubeLink | null {
  const trimmed = input.trim()
  if (VIDEO_ID_PATTERN.test(trimmed)) return { kind: 'video', id: trimmed }
  if (PLAYLIST_ID_PATTERN.test(trimmed)) return { kind: 'playlist', id: trimmed }

  let url: URL
  try {
    url = new URL(trimmed)
  } catch {
    return null
  }
  const host = url.hostname.replace(/^(www|m|music)\./, '')
  if (!YOUTUBE_HOSTS.includes(host)) return null

  const list = url.searchParams.get('list')
  if (list && PLAYLIST_ID_PATTERN.test(list) && !list.startsWith('RD')) return { kind: 'playlist', id: list }

  const [first, second] = url.pathname.split('/').filter(Boolean)
  const videoId =
    host === 'youtu.be' ? first : VIDEO_PATH_PREFIXES.includes(first ?? '') ? second : url.searchParams.get('v')
  return videoId && VIDEO_ID_PATTERN.test(videoId) ? { kind: 'video', id: videoId } : null
}

/** ISO-8601 duration (PT1H2M3S, P1DT2H, P0D) → seconds. Unparseable → 0. */
export function parseIsoDuration(iso: string): number {
  const m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(iso)
  if (!m) return 0
  const [, d = '0', h = '0', min = '0', s = '0'] = m
  return Number(d) * 86_400 + Number(h) * 3_600 + Number(min) * 60 + Number(s)
}

function pickThumbnail(t: Thumbnails | undefined): string | null {
  return t?.medium?.url ?? t?.high?.url ?? t?.default?.url ?? null
}

/**
 * Merges playlist items with video details. Items whose video is missing from
 * videos.list are private or deleted — they're kept (so positions stay stable)
 * but marked unavailable, using the placeholder title the playlist reports.
 */
export function buildVideoList(items: RawPlaylistItem[], videos: RawVideo[]): VideoMeta[] {
  const byId = new Map(videos.map((v) => [v.id, v]))
  const seen = new Set<string>()
  const result: VideoMeta[] = []

  for (const item of items) {
    const id = item.contentDetails.videoId
    if (seen.has(id)) continue
    seen.add(id)

    const video = byId.get(id)
    result.push(
      video
        ? {
            id,
            channelId: video.snippet.channelId,
            title: video.snippet.title,
            durationSeconds: parseIsoDuration(video.contentDetails.duration),
            thumbnailUrl: pickThumbnail(video.snippet.thumbnails),
            availability: video.status.embeddable ? 'available' : 'not_embeddable',
          }
        : {
            id,
            channelId: null,
            title: item.snippet.title,
            durationSeconds: 0,
            thumbnailUrl: null,
            availability: 'unavailable',
          },
    )
  }
  return result
}

// ─── HTTP ─────────────────────────────────────────────────────────────────────

async function ytGet<T>(apiKey: string, resource: string, params: Record<string, string>): Promise<T> {
  const url = `${API_BASE}/${resource}?${new URLSearchParams({ ...params, key: apiKey })}`
  const res = await fetch(url)
  if (res.ok) return (await res.json()) as T

  const body = (await res.json().catch(() => null)) as {
    error?: { message?: string; errors?: { reason?: string }[] }
  } | null
  const reason = body?.error?.errors?.[0]?.reason
  if (reason === 'quotaExceeded' || reason === 'rateLimitExceeded') {
    throw new YouTubeApiError('YouTube API daily quota exhausted — try again tomorrow', 429)
  }
  if (res.status === 404) throw new YouTubeApiError('Not found on YouTube, or private', 404)
  if (res.status === 400) throw new YouTubeApiError(body?.error?.message ?? 'Invalid YouTube request', 400)
  throw new YouTubeApiError(`YouTube API error (HTTP ${res.status})`, 502)
}

async function fetchPlaylistMeta(apiKey: string, playlistId: string): Promise<PlaylistMeta> {
  const res = await ytGet<ListResponse<RawPlaylist>>(apiKey, 'playlists', {
    part: 'snippet',
    id: playlistId,
    fields: 'items(id,snippet(title,description,channelId,channelTitle,thumbnails))',
  })
  const raw = res.items?.[0]
  if (!raw) throw new YouTubeApiError('Playlist not found or private', 404)

  return {
    id: raw.id,
    channelId: raw.snippet.channelId,
    channelTitle: raw.snippet.channelTitle,
    title: raw.snippet.title,
    description: raw.snippet.description || null,
    thumbnailUrl: pickThumbnail(raw.snippet.thumbnails),
  }
}

async function fetchPlaylistItems(apiKey: string, playlistId: string): Promise<RawPlaylistItem[]> {
  const items: RawPlaylistItem[] = []
  let pageToken: string | undefined

  do {
    const res = await ytGet<ListResponse<RawPlaylistItem>>(apiKey, 'playlistItems', {
      part: 'snippet,contentDetails',
      playlistId,
      maxResults: String(PAGE_SIZE),
      fields: 'nextPageToken,items(snippet(title,thumbnails),contentDetails(videoId))',
      ...(pageToken ? { pageToken } : {}),
    })
    items.push(...(res.items ?? []))
    pageToken = res.nextPageToken
  } while (pageToken && items.length < MAX_PLAYLIST_ITEMS)

  return items.slice(0, MAX_PLAYLIST_ITEMS)
}

async function fetchVideos(apiKey: string, ids: string[]): Promise<RawVideo[]> {
  const videos: RawVideo[] = []
  for (let i = 0; i < ids.length; i += PAGE_SIZE) {
    const res = await ytGet<ListResponse<RawVideo>>(apiKey, 'videos', {
      part: 'snippet,contentDetails,status',
      id: ids.slice(i, i + PAGE_SIZE).join(','),
      maxResults: String(PAGE_SIZE),
      fields: 'items(id,snippet(title,channelId,channelTitle,thumbnails),contentDetails(duration),status(embeddable))',
    })
    videos.push(...(res.items ?? []))
  }
  return videos
}

async function fetchPlaylistSnapshot(apiKey: string, playlistId: string): Promise<PlaylistSnapshot> {
  const playlist = await fetchPlaylistMeta(apiKey, playlistId)
  const items = await fetchPlaylistItems(apiKey, playlistId)
  const uniqueIds = [...new Set(items.map((i) => i.contentDetails.videoId))]
  const videos = await fetchVideos(apiKey, uniqueIds)
  return { playlist, videos: buildVideoList(items, videos) }
}

/** A single video wrapped as a one-video playlist (see singleVideoEntryId). */
async function fetchSingleVideoSnapshot(apiKey: string, videoId: string): Promise<PlaylistSnapshot> {
  const [raw] = await fetchVideos(apiKey, [videoId])
  if (!raw) throw new YouTubeApiError('Video not found or private', 404)
  // Unlike a playlist, there'd be nothing left to watch — refuse rather than add a dead entry
  if (!raw.status.embeddable) {
    throw new YouTubeApiError("This video's owner doesn't allow it to be played outside YouTube", 400)
  }

  const item: RawPlaylistItem = { snippet: { title: raw.snippet.title }, contentDetails: { videoId } }
  return {
    playlist: {
      id: singleVideoEntryId(videoId),
      channelId: raw.snippet.channelId,
      channelTitle: raw.snippet.channelTitle,
      title: raw.snippet.title,
      description: null,
      thumbnailUrl: pickThumbnail(raw.snippet.thumbnails),
    },
    videos: buildVideoList([item], [raw]),
  }
}

/** Fetches a library entry from YouTube — a real playlist or a single video. */
export function fetchEntrySnapshot(apiKey: string, entryId: string): Promise<PlaylistSnapshot> {
  const videoId = singleVideoIdOf(entryId)
  return videoId ? fetchSingleVideoSnapshot(apiKey, videoId) : fetchPlaylistSnapshot(apiKey, entryId)
}
