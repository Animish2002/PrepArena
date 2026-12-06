import { and, asc, count, eq, sql } from 'drizzle-orm'
import type {
  AddResourceRequest,
  QuestionStatRow,
  RoadmapProgressResponse,
  TopicDetailResponse,
  TopicStatus,
  UpdateTopicRequest,
  UserResource,
} from '@preParena/shared'
import type { DB } from '../db'
import { problems, userProgress, userTopicProgress, userTopicResources } from '../db/schema'

/** Keeps one topic's link list from growing without bound. */
export const MAX_RESOURCES_PER_TOPIC = 50

export class ResourceLimitError extends Error {}

interface TopicState {
  status: TopicStatus
  notes: string
  completedAt: number | null
}

const EMPTY_STATE: TopicState = { status: 'not_started', notes: '', completedAt: null }

/** Applies a partial update; completedAt is set on entering 'completed' and cleared on leaving it. */
export function nextTopicState(prev: TopicState | null, update: UpdateTopicRequest, now: number): TopicState {
  const base = prev ?? EMPTY_STATE
  const status = update.status ?? base.status
  const completedAt = status !== 'completed' ? null : base.status === 'completed' ? base.completedAt : now
  return { status, notes: update.notes ?? base.notes, completedAt }
}

async function readTopicState(db: DB, userId: string, topicId: string): Promise<TopicState | null> {
  const [row] = await db
    .select({ status: userTopicProgress.status, notes: userTopicProgress.notes, completedAt: userTopicProgress.completedAt })
    .from(userTopicProgress)
    .where(and(eq(userTopicProgress.userId, userId), eq(userTopicProgress.topicId, topicId)))
    .limit(1)
  return row ? { ...row, status: row.status as TopicStatus } : null
}

export async function getRoadmapProgress(db: DB, userId: string): Promise<RoadmapProgressResponse> {
  const [topicRows, questionStats] = await Promise.all([
    db
      .select({
        topicId: userTopicProgress.topicId,
        status: userTopicProgress.status,
        notes: userTopicProgress.notes,
        completedAt: userTopicProgress.completedAt,
        updatedAt: userTopicProgress.updatedAt,
      })
      .from(userTopicProgress)
      .where(eq(userTopicProgress.userId, userId)),
    db
      .select({
        subject: sql<string>`coalesce(${problems.subject}, 'dsa')`,
        topic: problems.topic,
        questionType: sql<string>`coalesce(${problems.questionType}, 'coding')`,
        total: count(),
        solved: sql<number>`coalesce(sum(case when ${userProgress.status} = 'solved' then 1 else 0 end), 0)`,
      })
      .from(problems)
      .leftJoin(userProgress, and(eq(userProgress.problemId, problems.id), eq(userProgress.userId, userId)))
      .groupBy(problems.subject, problems.topic, problems.questionType) as Promise<QuestionStatRow[]>,
  ])

  const topics: RoadmapProgressResponse['topics'] = {}
  for (const r of topicRows) {
    topics[r.topicId] = {
      status: r.status as TopicStatus,
      hasNotes: r.notes.trim().length > 0,
      completedAt: r.completedAt,
      updatedAt: r.updatedAt,
    }
  }
  return { topics, questionStats }
}

async function listResources(db: DB, userId: string, topicId: string): Promise<UserResource[]> {
  return db
    .select({
      id: userTopicResources.id,
      title: userTopicResources.title,
      url: userTopicResources.url,
      createdAt: userTopicResources.createdAt,
    })
    .from(userTopicResources)
    .where(and(eq(userTopicResources.userId, userId), eq(userTopicResources.topicId, topicId)))
    .orderBy(asc(userTopicResources.createdAt))
}

export async function getTopicDetail(db: DB, userId: string, topicId: string): Promise<TopicDetailResponse> {
  const [state, resources] = await Promise.all([
    readTopicState(db, userId, topicId),
    listResources(db, userId, topicId),
  ])
  return { ...(state ?? EMPTY_STATE), resources }
}

export async function updateTopic(
  db: DB,
  userId: string,
  topicId: string,
  update: UpdateTopicRequest,
): Promise<TopicState> {
  const now = Date.now()
  const next = nextTopicState(await readTopicState(db, userId, topicId), update, now)
  const row = { ...next, updatedAt: now }

  await db
    .insert(userTopicProgress)
    .values({ userId, topicId, ...row })
    .onConflictDoUpdate({ target: [userTopicProgress.userId, userTopicProgress.topicId], set: row })

  return next
}

export async function addResource(
  db: DB,
  userId: string,
  topicId: string,
  { url, title }: AddResourceRequest,
): Promise<UserResource> {
  const [{ n }] = await db
    .select({ n: count() })
    .from(userTopicResources)
    .where(and(eq(userTopicResources.userId, userId), eq(userTopicResources.topicId, topicId)))
  if (n >= MAX_RESOURCES_PER_TOPIC) {
    throw new ResourceLimitError(`A topic can hold at most ${MAX_RESOURCES_PER_TOPIC} links`)
  }

  const resource: UserResource = {
    id: crypto.randomUUID(),
    title: title?.trim() || new URL(url).hostname.replace(/^www\./, ''),
    url,
    createdAt: Date.now(),
  }
  await db.insert(userTopicResources).values({ ...resource, userId, topicId })
  return resource
}

export async function deleteResource(db: DB, userId: string, resourceId: string): Promise<boolean> {
  const deleted = await db
    .delete(userTopicResources)
    .where(and(eq(userTopicResources.id, resourceId), eq(userTopicResources.userId, userId)))
    .returning({ id: userTopicResources.id })
  return deleted.length > 0
}
