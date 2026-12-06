import type {
  AddResourceRequest,
  RoadmapProgressResponse,
  RoadmapTrack,
  TopicDetailResponse,
  TopicStatus,
  UpdateTopicRequest,
  UserResource,
} from '@preParena/shared'
import api from './api'

const topicPath = (topicId: string) => `/api/roadmap/topics/${encodeURIComponent(topicId)}`

export const roadmapApi = {
  progress: () => api.get<RoadmapProgressResponse>('/api/roadmap/progress').then((r) => r.data),

  topic: (topicId: string) => api.get<TopicDetailResponse>(topicPath(topicId)).then((r) => r.data),

  update: (topicId: string, body: UpdateTopicRequest) =>
    api
      .put<{ status: TopicStatus; notes: string; completedAt: number | null }>(topicPath(topicId), body)
      .then((r) => r.data),

  addResource: (topicId: string, body: AddResourceRequest) =>
    api.post<{ resource: UserResource }>(`${topicPath(topicId)}/resources`, body).then((r) => r.data.resource),

  removeResource: (resourceId: string) => api.delete(`/api/roadmap/resources/${encodeURIComponent(resourceId)}`),
}

export function statusOf(progress: RoadmapProgressResponse | null, topicId: string): TopicStatus {
  return progress?.topics[topicId]?.status ?? 'not_started'
}

export function trackCounts(track: RoadmapTrack, progress: RoadmapProgressResponse | null) {
  let completed = 0
  let inProgress = 0
  for (const t of track.topics) {
    const s = statusOf(progress, t.id)
    if (s === 'completed') completed++
    else if (s === 'in_progress') inProgress++
  }
  return { total: track.topics.length, completed, inProgress }
}

/** Deep link into the Problems page filtered to one question-bank topic. */
export const problemsLink = (subject: string, topic: string) =>
  `/problems?${new URLSearchParams({ subject, topic })}`

export const youtubePlaylistUrl = (playlistId: string) =>
  `https://www.youtube.com/playlist?list=${encodeURIComponent(playlistId)}`
