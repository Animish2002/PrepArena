import { and, eq, gte, lte, sql } from 'drizzle-orm'
import type { DB } from '../db'
import { activityLog, problems, revisionSchedule, solveSessions, userProgress, userXp } from '../db/schema'
import type { Env } from '../types/env'
import { maybeUpdateChallengeProgress } from '../routes/challenges'

export const DAY = 86_400_000
export const XP_MAP: Record<string, number> = { easy: 10, medium: 25, hard: 50 }
export const MCQ_XP_MAP: Record<string, number> = { easy: 5, medium: 10, hard: 15 }
const REVISION_DAYS = [1, 3, 7, 15, 30]
/** Confidence recorded when the caller doesn't supply one (e.g. the LeetCode extension) */
const DEFAULT_CONFIDENCE = 3

export function weekStart(ts: number): number {
  const d = new Date(ts)
  d.setHours(0, 0, 0, 0)
  d.setDate(d.getDate() - d.getDay())
  return d.getTime()
}

export function monthStart(ts: number): number {
  const d = new Date(ts)
  d.setDate(1)
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}

export async function scheduleRevisions(db: DB, userId: string, problemId: string, now: number) {
  for (const days of REVISION_DAYS) {
    const dueDate = now + days * DAY
    const [existing] = await db
      .select({ id: revisionSchedule.id })
      .from(revisionSchedule)
      .where(
        and(
          eq(revisionSchedule.userId, userId),
          eq(revisionSchedule.problemId, problemId),
          gte(revisionSchedule.dueDate, dueDate - DAY / 2),
          lte(revisionSchedule.dueDate, dueDate + DAY / 2),
          eq(revisionSchedule.completed, 0),
        ),
      )
      .limit(1)

    if (!existing) {
      await db.insert(revisionSchedule).values({
        id: crypto.randomUUID(),
        userId,
        problemId,
        dueDate,
        completed: 0,
      })
    }
  }
}

export async function awardXp(db: DB, userId: string, xpGained: number): Promise<void> {
  const ws = weekStart(Date.now())
  const ms = monthStart(Date.now())

  await db
    .insert(userXp)
    .values({
      userId,
      totalXp: xpGained,
      weeklyXp: xpGained,
      monthlyXp: xpGained,
      weekStart: ws,
      monthStart: ms,
    })
    .onConflictDoUpdate({
      target: userXp.userId,
      set: {
        totalXp: sql`${userXp.totalXp} + ${xpGained}`,
        weeklyXp: sql`CASE WHEN ${userXp.weekStart} = ${ws} THEN ${userXp.weeklyXp} + ${xpGained} ELSE ${xpGained} END`,
        monthlyXp: sql`CASE WHEN ${userXp.monthStart} = ${ms} THEN ${userXp.monthlyXp} + ${xpGained} ELSE ${xpGained} END`,
        weekStart: ws,
        monthStart: ms,
      },
    })
}

type Problem = typeof problems.$inferSelect

export interface SolveInput {
  /** 1–4; omitted keeps the existing rating (or the default for a first solve) */
  confidence?: number
  durationSeconds?: number
  startedAt?: number
}

/**
 * Everything that happens when a non-MCQ problem is solved, whichever client
 * reported it: progress upsert, solve session, spaced revisions, XP, activity
 * feed and weekly-challenge credit.
 */
export async function recordSolve(db: DB, env: Env, userId: string, problem: Problem, input: SolveInput) {
  const now = Date.now()

  await db
    .insert(userProgress)
    .values({
      id: crypto.randomUUID(),
      userId,
      problemId: problem.id,
      status: 'solved',
      confidence: input.confidence ?? DEFAULT_CONFIDENCE,
      attempts: 1,
      firstSolvedAt: now,
      lastSolvedAt: now,
    })
    .onConflictDoUpdate({
      target: [userProgress.userId, userProgress.problemId],
      set: {
        status: 'solved',
        confidence: input.confidence ?? sql`coalesce(${userProgress.confidence}, ${DEFAULT_CONFIDENCE})`,
        attempts: sql`${userProgress.attempts} + 1`,
        // A row created by an earlier failed attempt has no first-solve time yet
        firstSolvedAt: sql`coalesce(${userProgress.firstSolvedAt}, ${now})`,
        lastSolvedAt: now,
      },
    })

  // Theory questions have no timer — skip solve session recording
  if (problem.questionType !== 'theory' && input.durationSeconds != null && input.startedAt != null) {
    await db.insert(solveSessions).values({
      id: crypto.randomUUID(),
      userId,
      problemId: problem.id,
      startedAt: input.startedAt,
      endedAt: now,
      durationSeconds: input.durationSeconds,
    })
  }

  await scheduleRevisions(db, userId, problem.id, now)

  const xpGained = XP_MAP[problem.difficulty ?? 'easy'] ?? 10
  await awardXp(db, userId, xpGained)

  await db.insert(activityLog).values({
    id: crypto.randomUUID(),
    userId,
    type: 'solved',
    payload: JSON.stringify({
      problem_title: problem.title,
      topic: problem.topic,
      difficulty: problem.difficulty,
      question_type: problem.questionType,
      duration_seconds: input.durationSeconds ?? null,
    }),
    createdAt: now,
  })

  const [xpRow] = await db.select({ totalXp: userXp.totalXp }).from(userXp).where(eq(userXp.userId, userId)).limit(1)

  const challenge = await maybeUpdateChallengeProgress(
    db,
    env,
    userId,
    problem.id,
    input.durationSeconds ?? 0,
  ).catch(() => null)

  return { xpGained, totalXp: xpRow?.totalXp ?? xpGained, challenge }
}
