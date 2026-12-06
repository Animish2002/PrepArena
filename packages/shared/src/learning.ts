// Contract shared by the API and the web app for the video-learning feature.

export const SUBJECTS = [
  { id: 'dsa', label: 'DSA' },
  { id: 'sql', label: 'SQL' },
  { id: 'java', label: 'Java' },
  { id: 'oops', label: 'OOPs' },
  { id: 'spring-boot', label: 'Spring Boot' },
  { id: 'system-design', label: 'System Design' },
  { id: 'javascript', label: 'JavaScript' },
  { id: 'react', label: 'React' },
  { id: 'angular', label: 'Angular' },
  { id: 'rxjs', label: 'RxJS' },
  { id: 'nodejs', label: 'Node.js' },
  { id: 'os', label: 'Operating Systems' },
  { id: 'networks', label: 'Computer Networks' },
] as const

export type SubjectId = (typeof SUBJECTS)[number]['id']

export const SUBJECT_IDS = SUBJECTS.map((s) => s.id) as [SubjectId, ...SubjectId[]]

export type VideoAvailability = 'available' | 'not_embeddable' | 'unavailable'

// A single video added on its own is stored as a one-video library entry, so the
// player, progress tracking and library code treat it exactly like a playlist.
// Real playlist ids start with an uppercase prefix (PL, UU, OL…), so this can't clash.
const SINGLE_VIDEO_PREFIX = 'video_'

export function singleVideoEntryId(videoId: string): string {
  return SINGLE_VIDEO_PREFIX + videoId
}

/** The video id when the library entry is a single video, otherwise null. */
export function singleVideoIdOf(entryId: string): string | null {
  return entryId.startsWith(SINGLE_VIDEO_PREFIX) ? entryId.slice(SINGLE_VIDEO_PREFIX.length) : null
}

export interface VideoProgress {
  positionSeconds: number
  maxPositionSeconds: number
  watchedSeconds: number
  completed: boolean
  completedAt: number | null
  lastAccessedAt: number
}

export interface PlaylistSummary {
  id: string
  title: string
  channelTitle: string
  thumbnailUrl: string | null
  subject: SubjectId
  addedAt: number
  totalVideos: number
  completedVideos: number
  totalSeconds: number
  watchedSeconds: number
  lastAccessedAt: number | null
}

export interface PlaylistVideo {
  id: string
  position: number
  title: string
  durationSeconds: number
  thumbnailUrl: string | null
  availability: VideoAvailability
  progress: VideoProgress | null
}

export interface PlaylistDetail {
  id: string
  title: string
  description: string | null
  channelId: string
  channelTitle: string
  subject: SubjectId
  videos: PlaylistVideo[]
}

export interface AddPlaylistRequest {
  url: string
  subject: SubjectId
}

export interface SaveProgressRequest {
  playlistId: string
  positionSeconds?: number
  watchedSeconds?: number
  completed?: boolean
}
