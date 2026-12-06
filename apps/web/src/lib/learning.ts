import type {
  AddPlaylistRequest,
  PlaylistDetail,
  PlaylistSummary,
  PlaylistVideo,
  SaveProgressRequest,
  VideoProgress,
} from '@preParena/shared'
import api, { API_URL, authHeaders } from './api'

export const learningApi = {
  list: () => api.get<{ playlists: PlaylistSummary[] }>('/api/learning/playlists').then((r) => r.data.playlists),

  get: (playlistId: string) =>
    api
      .get<{ playlist: PlaylistDetail }>(`/api/learning/playlists/${encodeURIComponent(playlistId)}`)
      .then((r) => r.data.playlist),

  add: (body: AddPlaylistRequest) =>
    api.post<{ playlist: PlaylistDetail }>('/api/learning/playlists', body).then((r) => r.data.playlist),

  remove: (playlistId: string) => api.delete(`/api/learning/playlists/${encodeURIComponent(playlistId)}`),

  /** Uses fetch + keepalive (not axios) so the final save survives navigation and tab close. */
  saveProgress: async (videoId: string, body: SaveProgressRequest): Promise<VideoProgress> => {
    const res = await fetch(`${API_URL}/api/learning/videos/${encodeURIComponent(videoId)}/progress`, {
      method: 'PUT',
      keepalive: true,
      headers: { 'Content-Type': 'application/json', ...authHeaders() },
      body: JSON.stringify(body),
    })
    if (!res.ok) throw new Error(`Saving progress failed (HTTP ${res.status})`)
    return ((await res.json()) as { progress: VideoProgress }).progress
  },
}

// ─── Resume logic ─────────────────────────────────────────────────────────────

export const isPlayable = (v: PlaylistVideo) => v.availability === 'available'

/** The video to open first: the last one touched if unfinished, else the first unfinished, else the first. */
export function resumeVideo(videos: PlaylistVideo[]): PlaylistVideo | undefined {
  const playable = videos.filter(isPlayable)
  const lastTouched = playable
    .filter((v) => v.progress)
    .sort((a, b) => b.progress!.lastAccessedAt - a.progress!.lastAccessedAt)[0]

  if (lastTouched && !lastTouched.progress!.completed) return lastTouched
  return playable.find((v) => !v.progress?.completed) ?? playable[0]
}

/** Where playback should start: the saved position, unless the video was already finished. */
export function startPosition(video: PlaylistVideo): number {
  const p = video.progress
  if (!p || p.completed) return 0
  // Restarting a few seconds early gives back context after a break
  return Math.max(0, p.positionSeconds - 3)
}

// ─── Formatting ───────────────────────────────────────────────────────────────

/** 933 → "15:33", 3723 → "1:02:03" */
export function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.round(totalSeconds))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = String(s % 60).padStart(2, '0')
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`
}

/** 12000 → "3h 20m", 300 → "5m", 20 → "<1m" */
export function formatHours(totalSeconds: number): string {
  if (totalSeconds > 0 && totalSeconds < 60) return '<1m'
  const minutes = Math.round(totalSeconds / 60)
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  if (h === 0) return `${m}m`
  return m === 0 ? `${h}h` : `${h}h ${m}m`
}
