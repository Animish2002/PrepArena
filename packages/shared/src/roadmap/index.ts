import type { SubjectId } from '../learning'
import { angularTrack } from './tracks/angular'
import { csFundamentalsTrack } from './tracks/csFundamentals'
import { databasesTrack } from './tracks/databases'
import { javaTrack } from './tracks/java'
import { javascriptTrack } from './tracks/javascript'
import { nodejsTrack } from './tracks/nodejs'
import { reactTrack } from './tracks/react'
import { springBootTrack } from './tracks/springBoot'
import { systemDesignTrack } from './tracks/systemDesign'
import type { RoadmapTopic, RoadmapTrack, TopicStatus } from './types'

export * from './types'

/** Ordered by value for a Java backend / full-stack role. */
export const ROADMAP: RoadmapTrack[] = [
  javaTrack,
  springBootTrack,
  databasesTrack,
  csFundamentalsTrack,
  systemDesignTrack,
  javascriptTrack,
  reactTrack,
  angularTrack,
  nodejsTrack,
]

export const TOPIC_STATUSES = ['not_started', 'in_progress', 'completed'] as const satisfies readonly TopicStatus[]

const topicIndex = new Map<string, { topic: RoadmapTopic; track: RoadmapTrack }>(
  ROADMAP.flatMap((track) => track.topics.map((topic) => [topic.id, { topic, track }] as const)),
)

export function findTopic(id: string) {
  return topicIndex.get(id)
}

export function findTrack(id: string) {
  return ROADMAP.find((t) => t.id === id)
}

// ─── API contract ─────────────────────────────────────────────────────────────

export interface TopicProgress {
  status: TopicStatus
  hasNotes: boolean
  completedAt: number | null
  updatedAt: number
}

/** Question-bank totals per subject/topic/type, with how many the user has solved. */
export interface QuestionStatRow {
  subject: string
  topic: string
  questionType: string
  total: number
  solved: number
}

export interface RoadmapProgressResponse {
  topics: Record<string, TopicProgress>
  questionStats: QuestionStatRow[]
}

export interface UserResource {
  id: string
  title: string
  url: string
  createdAt: number
}

export interface TopicDetailResponse {
  status: TopicStatus
  notes: string
  completedAt: number | null
  resources: UserResource[]
}

export interface UpdateTopicRequest {
  status?: TopicStatus
  notes?: string
}

export interface AddResourceRequest {
  url: string
  title?: string
}

// ─── Question stats for a topic ──────────────────────────────────────────────

export interface Tally {
  total: number
  solved: number
}

export interface TopicQuestionSummary {
  /** Theory questions — the ones you answer out loud in an interview */
  interview: Tally
  /** Coding, SQL and MCQ questions */
  practice: Tally
  /** Per question-bank topic, for deep links into the Problems page */
  groups: { subject: SubjectId; topic: string; total: number; solved: number }[]
}

export function summariseTopicQuestions(topic: RoadmapTopic, rows: QuestionStatRow[]): TopicQuestionSummary {
  const summary: TopicQuestionSummary = {
    interview: { total: 0, solved: 0 },
    practice: { total: 0, solved: 0 },
    groups: [],
  }

  for (const link of topic.questions ?? []) {
    for (const name of link.topics) {
      const matching = rows.filter((r) => r.subject === link.subject && r.topic === name)
      if (matching.length === 0) continue

      const group = { subject: link.subject, topic: name, total: 0, solved: 0 }
      for (const row of matching) {
        const bucket = row.questionType === 'theory' ? summary.interview : summary.practice
        bucket.total += row.total
        bucket.solved += row.solved
        group.total += row.total
        group.solved += row.solved
      }
      summary.groups.push(group)
    }
  }
  return summary
}
