import type { SubjectId } from '../learning'

export type TopicDifficulty = 'beginner' | 'intermediate' | 'advanced'

export interface ResourceLink {
  title: string
  url: string
}

/** Points into the question bank: problems with this subject and one of these topic names. */
export interface QuestionLink {
  subject: SubjectId
  topics: string[]
}

export interface RoadmapTopic {
  /** Globally unique, stable slug — user progress is stored against it */
  id: string
  title: string
  /** What it is and why interviewers care, in a sentence or two */
  summary: string
  difficulty: TopicDifficulty
  /** Topic ids worth knowing first */
  prerequisites?: string[]
  /** What you should be able to explain or do in an interview */
  keyPoints: string[]
  /** Official or canonical reading */
  docs: ResourceLink[]
  questions?: QuestionLink[]
}

export interface RecommendedPlaylist {
  /** YouTube playlist id */
  id: string
  title: string
  channel: string
}

export interface RoadmapTrack {
  id: string
  title: string
  description: string
  /** Subjects whose playlists in the user's library belong to this track */
  subjects: SubjectId[]
  playlists?: RecommendedPlaylist[]
  topics: RoadmapTopic[]
}

export type TopicStatus = 'not_started' | 'in_progress' | 'completed'
