import { and, asc, desc, eq, sql } from 'drizzle-orm'
import type { BatchItem } from 'drizzle-orm/batch'
import type { PlaylistDetail, PlaylistSummary, SaveProgressRequest, SubjectId, VideoProgress } from '@preParena/shared'
import type { DB } from '../db'
import { userPlaylists, userVideoProgress, ytPlaylistItems, ytPlaylists, ytVideos } from '../db/schema'
import { fetchEntrySnapshot } from '../lib/youtube'
import { applyProgressUpdate } from '../lib/videoProgress'

/** Catalog rows older than this are re-fetched from YouTube on the next import. */
const CATALOG_TTL_MS = 7 * 86_400_000
/** D1 allows at most 100 bound parameters per statement. */
const D1_MAX_PARAMS = 100

export class NotFoundError extends Error {}

function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = []
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size))
  return out
}

// ─── Catalog sync ─────────────────────────────────────────────────────────────

/**
 * Ensures a library entry (playlist or single video — see singleVideoEntryId) and
 * its videos are cached locally; hits YouTube only when missing or stale.
 */
async function syncPlaylist(db: DB, apiKey: string, playlistId: string): Promise<void> {
  const [cached] = await db
    .select({ fetchedAt: ytPlaylists.fetchedAt })
    .from(ytPlaylists)
    .where(eq(ytPlaylists.id, playlistId))
    .limit(1)
  if (cached && Date.now() - cached.fetchedAt < CATALOG_TTL_MS) return

  const { playlist, videos } = await fetchEntrySnapshot(apiKey, playlistId)
  const fetchedAt = Date.now()

  const videoRows = videos.map((v) => ({ ...v, fetchedAt }))
  const itemRows = videos.map((v, position) => ({ playlistId, videoId: v.id, position }))

  const statements: BatchItem<'sqlite'>[] = [
    db
      .insert(ytPlaylists)
      .values({ ...playlist, fetchedAt })
      .onConflictDoUpdate({
        target: ytPlaylists.id,
        set: {
          channelId: playlist.channelId,
          channelTitle: playlist.channelTitle,
          title: playlist.title,
          description: playlist.description,
          thumbnailUrl: playlist.thumbnailUrl,
          fetchedAt,
        },
      }),
    ...chunk(videoRows, Math.floor(D1_MAX_PARAMS / 7)).map((rows) =>
      db
        .insert(ytVideos)
        .values(rows)
        .onConflictDoUpdate({
          target: ytVideos.id,
          set: {
            channelId: sql`excluded.channel_id`,
            title: sql`excluded.title`,
            durationSeconds: sql`excluded.duration_seconds`,
            thumbnailUrl: sql`excluded.thumbnail_url`,
            availability: sql`excluded.availability`,
            fetchedAt: sql`excluded.fetched_at`,
          },
        }),
    ),
    // Replace membership wholesale so removed / reordered videos are reflected
    db.delete(ytPlaylistItems).where(eq(ytPlaylistItems.playlistId, playlistId)),
    ...chunk(itemRows, Math.floor(D1_MAX_PARAMS / 3)).map((rows) => db.insert(ytPlaylistItems).values(rows)),
  ]

  // Atomic: a failure part-way leaves the previous snapshot intact
  await db.batch(statements as [BatchItem<'sqlite'>, ...BatchItem<'sqlite'>[]])
}

// ─── Library ──────────────────────────────────────────────────────────────────

export async function addPlaylistToLibrary(
  db: DB,
  apiKey: string,
  userId: string,
  playlistId: string,
  subject: SubjectId,
): Promise<void> {
  await syncPlaylist(db, apiKey, playlistId)
  await db
    .insert(userPlaylists)
    .values({ userId, playlistId, subject, addedAt: Date.now() })
    .onConflictDoUpdate({ target: [userPlaylists.userId, userPlaylists.playlistId], set: { subject } })
}

export async function removePlaylistFromLibrary(db: DB, userId: string, playlistId: string): Promise<boolean> {
  // Watch history is intentionally kept — re-adding the playlist restores it
  const deleted = await db
    .delete(userPlaylists)
    .where(and(eq(userPlaylists.userId, userId), eq(userPlaylists.playlistId, playlistId)))
    .returning({ playlistId: userPlaylists.playlistId })
  return deleted.length > 0
}

export async function listLibrary(db: DB, userId: string): Promise<PlaylistSummary[]> {
  const lastAccessed = sql<number | null>`max(${userVideoProgress.lastAccessedAt})`

  const rows = await db
    .select({
      id: ytPlaylists.id,
      title: ytPlaylists.title,
      channelTitle: ytPlaylists.channelTitle,
      thumbnailUrl: ytPlaylists.thumbnailUrl,
      subject: userPlaylists.subject,
      addedAt: userPlaylists.addedAt,
      totalVideos: sql<number>`count(${ytVideos.id})`,
      completedVideos: sql<number>`coalesce(sum(${userVideoProgress.completed}), 0)`,
      totalSeconds: sql<number>`coalesce(sum(${ytVideos.durationSeconds}), 0)`,
      watchedSeconds: sql<number>`coalesce(sum(${userVideoProgress.watchedSeconds}), 0)`,
      lastAccessedAt: lastAccessed,
    })
    .from(userPlaylists)
    .innerJoin(ytPlaylists, eq(ytPlaylists.id, userPlaylists.playlistId))
    .leftJoin(ytPlaylistItems, eq(ytPlaylistItems.playlistId, ytPlaylists.id))
    // Only videos that can be played here count towards totals
    .leftJoin(ytVideos, and(eq(ytVideos.id, ytPlaylistItems.videoId), eq(ytVideos.availability, 'available')))
    .leftJoin(
      userVideoProgress,
      and(eq(userVideoProgress.videoId, ytVideos.id), eq(userVideoProgress.userId, userId)),
    )
    .where(eq(userPlaylists.userId, userId))
    .groupBy(ytPlaylists.id)
    .orderBy(desc(sql`coalesce(${lastAccessed}, ${userPlaylists.addedAt})`))

  return rows.map((r) => ({ ...r, subject: r.subject as SubjectId }))
}

export async function getPlaylistDetail(db: DB, userId: string, playlistId: string): Promise<PlaylistDetail> {
  const [playlist] = await db
    .select({
      id: ytPlaylists.id,
      title: ytPlaylists.title,
      description: ytPlaylists.description,
      channelId: ytPlaylists.channelId,
      channelTitle: ytPlaylists.channelTitle,
      subject: userPlaylists.subject,
    })
    .from(userPlaylists)
    .innerJoin(ytPlaylists, eq(ytPlaylists.id, userPlaylists.playlistId))
    .where(and(eq(userPlaylists.userId, userId), eq(userPlaylists.playlistId, playlistId)))
    .limit(1)
  if (!playlist) throw new NotFoundError('Playlist is not in your library')

  const rows = await db
    .select({
      id: ytVideos.id,
      position: ytPlaylistItems.position,
      title: ytVideos.title,
      durationSeconds: ytVideos.durationSeconds,
      thumbnailUrl: ytVideos.thumbnailUrl,
      availability: ytVideos.availability,
      progressAccessedAt: userVideoProgress.lastAccessedAt,
      positionSeconds: userVideoProgress.positionSeconds,
      maxPositionSeconds: userVideoProgress.maxPositionSeconds,
      watchedSeconds: userVideoProgress.watchedSeconds,
      completed: userVideoProgress.completed,
      completedAt: userVideoProgress.completedAt,
    })
    .from(ytPlaylistItems)
    .innerJoin(ytVideos, eq(ytVideos.id, ytPlaylistItems.videoId))
    .leftJoin(
      userVideoProgress,
      and(eq(userVideoProgress.videoId, ytVideos.id), eq(userVideoProgress.userId, userId)),
    )
    .where(eq(ytPlaylistItems.playlistId, playlistId))
    .orderBy(asc(ytPlaylistItems.position))

  return {
    ...playlist,
    subject: playlist.subject as SubjectId,
    videos: rows.map((r) => ({
      id: r.id,
      position: r.position,
      title: r.title,
      durationSeconds: r.durationSeconds,
      thumbnailUrl: r.thumbnailUrl,
      availability: r.availability as PlaylistDetail['videos'][number]['availability'],
      progress:
        r.progressAccessedAt == null
          ? null
          : {
              positionSeconds: r.positionSeconds ?? 0,
              maxPositionSeconds: r.maxPositionSeconds ?? 0,
              watchedSeconds: r.watchedSeconds ?? 0,
              completed: r.completed === 1,
              completedAt: r.completedAt,
              lastAccessedAt: r.progressAccessedAt,
            },
    })),
  }
}

// ─── Progress ─────────────────────────────────────────────────────────────────

export async function saveVideoProgress(
  db: DB,
  userId: string,
  videoId: string,
  { playlistId, ...update }: SaveProgressRequest,
): Promise<VideoProgress> {
  // Scopes the write to a video that really belongs to a playlist in the user's library
  const [video] = await db
    .select({ durationSeconds: ytVideos.durationSeconds })
    .from(userPlaylists)
    .innerJoin(ytPlaylistItems, eq(ytPlaylistItems.playlistId, userPlaylists.playlistId))
    .innerJoin(ytVideos, eq(ytVideos.id, ytPlaylistItems.videoId))
    .where(
      and(
        eq(userPlaylists.userId, userId),
        eq(userPlaylists.playlistId, playlistId),
        eq(ytPlaylistItems.videoId, videoId),
      ),
    )
    .limit(1)
  if (!video) throw new NotFoundError('Video is not part of a playlist in your library')

  const [prev] = await db
    .select()
    .from(userVideoProgress)
    .where(and(eq(userVideoProgress.userId, userId), eq(userVideoProgress.videoId, videoId)))
    .limit(1)

  const now = Date.now()
  const next = applyProgressUpdate(
    prev ? { ...prev, completed: prev.completed === 1 } : null,
    update,
    video.durationSeconds,
    now,
  )
  const row = { ...next, completed: next.completed ? 1 : 0, playlistId, lastAccessedAt: now }

  await db
    .insert(userVideoProgress)
    .values({ userId, videoId, ...row })
    .onConflictDoUpdate({ target: [userVideoProgress.userId, userVideoProgress.videoId], set: row })

  return { ...next, lastAccessedAt: now }
}
