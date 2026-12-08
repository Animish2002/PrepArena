import { sqliteTable, text, integer, uniqueIndex, index, primaryKey } from 'drizzle-orm/sqlite-core'

// ─── Users ───────────────────────────────────────────────────────────────────

export const users = sqliteTable('users', {
  id: text('id').primaryKey(),
  email: text('email').notNull().unique(),
  name: text('name').notNull(),
  username: text('username').notNull().unique(),
  avatarUrl: text('avatar_url'),
  createdAt: integer('created_at'),
  leetcodeUsername: text('leetcode_username'),
  leetcodeLastSyncedAt: integer('leetcode_last_synced_at'),
  // PBKDF2 hash for email + password sign-in (lib/password.ts); null = Google only
  passwordHash: text('password_hash'),
  passwordUpdatedAt: integer('password_updated_at'),
})

// ─── Problems ────────────────────────────────────────────────────────────────

export const problems = sqliteTable('problems', {
  id: text('id').primaryKey(),
  title: text('title').notNull(),
  topic: text('topic').notNull(),
  subtopic: text('subtopic'),
  // 'easy' | 'medium' | 'hard'
  difficulty: text('difficulty'),
  // 'leetcode' | 'gfg' | 'codechef'
  platform: text('platform'),
  platformLink: text('platform_link'),
  estimatedMinutes: integer('estimated_minutes'),
  // 'striver-a2z' | 'striver-sde' | 'blind-75' | 'neetcode-150' | 'leetcode-sql-50' | 'hackerrank-sql' | 'java-interview' | 'oops-concepts' | 'spring-interview'
  sheet: text('sheet'),
  problemNumber: integer('problem_number'),
  // JSON stringified string[]
  tags: text('tags'),
  // 'coding' | 'sql' | 'theory' | 'mcq'
  questionType: text('question_type').default('coding'),
  // 'dsa' | 'sql' | 'java' | 'oops' | 'spring-boot' | 'system-design'
  subject: text('subject').default('dsa'),
  // theory: Markdown string; mcq: JSON {question, options, correct_index, explanation}; coding/sql: null
  content: text('content'),
  // e.g. 'baeldung' | 'official-docs' | 'custom' | 'leetcode'
  contentSource: text('content_source'),
  // join key for LeetCode sync — e.g. 'two-sum'
  leetcodeSlug: text('leetcode_slug'),
})

// ─── Friendships ─────────────────────────────────────────────────────────────

export const friendships = sqliteTable('friendships', {
  id: text('id').primaryKey(),
  userA: text('user_a').notNull().references(() => users.id),
  userB: text('user_b').notNull().references(() => users.id),
  // 'pending' | 'accepted'
  status: text('status').notNull().default('pending'),
  createdAt: integer('created_at'),
})

// ─── Friend Invites ───────────────────────────────────────────────────────────

export const friendInvites = sqliteTable('friend_invites', {
  id: text('id').primaryKey(),
  senderId: text('sender_id').notNull().references(() => users.id),
  token: text('token').notNull().unique(),
  expiresAt: integer('expires_at'),
  // boolean as 0 | 1
  used: integer('used').notNull().default(0),
})

// ─── User Progress ────────────────────────────────────────────────────────────

export const userProgress = sqliteTable('user_progress', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().references(() => users.id),
  problemId: text('problem_id').notNull().references(() => problems.id),
  // 'unseen' | 'attempted' | 'solved'
  status: text('status').notNull().default('unseen'),
  // 1=didnt_get | 2=needs_revision | 3=good | 4=mastered
  confidence: integer('confidence'),
  attempts: integer('attempts').notNull().default(0),
  firstSolvedAt: integer('first_solved_at'),
  lastSolvedAt: integer('last_solved_at'),
}, (table) => [
  uniqueIndex('user_progress_user_problem_idx').on(table.userId, table.problemId),
])

// ─── Solve Sessions ───────────────────────────────────────────────────────────

export const solveSessions = sqliteTable('solve_sessions', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().references(() => users.id),
  problemId: text('problem_id').notNull().references(() => problems.id),
  startedAt: integer('started_at'),
  endedAt: integer('ended_at'),
  durationSeconds: integer('duration_seconds'),
})

// ─── Revision Schedule ────────────────────────────────────────────────────────

export const revisionSchedule = sqliteTable('revision_schedule', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().references(() => users.id),
  problemId: text('problem_id').notNull().references(() => problems.id),
  dueDate: integer('due_date'),
  completed: integer('completed').notNull().default(0),
})

// ─── Problem Notes ────────────────────────────────────────────────────────────

export const problemNotes = sqliteTable('problem_notes', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().references(() => users.id),
  problemId: text('problem_id').notNull().references(() => problems.id),
  content: text('content'),
  updatedAt: integer('updated_at'),
}, (table) => [
  uniqueIndex('problem_notes_user_problem_idx').on(table.userId, table.problemId),
])

// ─── Bookmarks ────────────────────────────────────────────────────────────────

export const bookmarks = sqliteTable('bookmarks', {
  userId: text('user_id').notNull().references(() => users.id),
  problemId: text('problem_id').notNull().references(() => problems.id),
  createdAt: integer('created_at'),
}, (table) => [
  primaryKey({ columns: [table.userId, table.problemId] }),
])

// ─── Groups ───────────────────────────────────────────────────────────────────

export const groups = sqliteTable('groups', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  creatorId: text('creator_id').notNull().references(() => users.id),
  weeklyGoal: integer('weekly_goal').notNull().default(20),
  createdAt: integer('created_at'),
})

// ─── Group Members ────────────────────────────────────────────────────────────

export const groupMembers = sqliteTable('group_members', {
  groupId: text('group_id').notNull().references(() => groups.id),
  userId: text('user_id').notNull().references(() => users.id),
  joinedAt: integer('joined_at'),
}, (table) => [
  primaryKey({ columns: [table.groupId, table.userId] }),
])

// ─── Battles ─────────────────────────────────────────────────────────────────

export const battles = sqliteTable('battles', {
  id: text('id').primaryKey(),
  challengerId: text('challenger_id').notNull().references(() => users.id),
  opponentId: text('opponent_id').notNull().references(() => users.id),
  // 'pending' | 'active' | 'completed'
  status: text('status').notNull().default('pending'),
  // JSON stringified string[] of 5 problem ids
  problemIds: text('problem_ids'),
  startedAt: integer('started_at'),
  endedAt: integer('ended_at'),
  winnerId: text('winner_id'),
  challengerRatingDelta: integer('challenger_rating_delta'),
  opponentRatingDelta: integer('opponent_rating_delta'),
})

// ─── Activity Log ─────────────────────────────────────────────────────────────

export const activityLog = sqliteTable('activity_log', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().references(() => users.id),
  // 'solved' | 'battle_won' | 'streak' | 'revision'
  type: text('type').notNull(),
  // JSON stringified arbitrary payload
  payload: text('payload'),
  createdAt: integer('created_at'),
})

// ─── User Ratings ─────────────────────────────────────────────────────────────

export const userRatings = sqliteTable('user_ratings', {
  userId: text('user_id').primaryKey().references(() => users.id),
  rating: integer('rating').notNull().default(1200),
  battlesWon: integer('battles_won').notNull().default(0),
  battlesLost: integer('battles_lost').notNull().default(0),
})

// ─── User XP ──────────────────────────────────────────────────────────────────

export const userXp = sqliteTable('user_xp', {
  userId: text('user_id').primaryKey().references(() => users.id),
  totalXp: integer('total_xp').notNull().default(0),
  weeklyXp: integer('weekly_xp').notNull().default(0),
  monthlyXp: integer('monthly_xp').notNull().default(0),
  // Unix ms timestamps used to detect period rollovers
  weekStart: integer('week_start'),
  monthStart: integer('month_start'),
})

// ─── Weekly Challenges ────────────────────────────────────────────────────────

export const weeklyChallenges = sqliteTable('weekly_challenges', {
  id: text('id').primaryKey(),
  weekStart: integer('week_start').notNull(),
  title: text('title').notNull(),
  description: text('description').notNull(),
  // 'topic_blitz' | 'speed_run' | 'accuracy' | 'mixed'
  type: text('type').notNull(),
  // JSON array of 7-10 problem ids
  problemIds: text('problem_ids').notNull(),
  xpReward: integer('xp_reward').notNull().default(200),
  badgeName: text('badge_name').notNull(),
  createdAt: integer('created_at'),
})

// ─── Conversations ────────────────────────────────────────────────────────────

export const conversations = sqliteTable('conversations', {
  id: text('id').primaryKey(),
  // user_a is always the lexicographically smaller user id
  userA: text('user_a').notNull().references(() => users.id),
  userB: text('user_b').notNull().references(() => users.id),
  createdAt: integer('created_at'),
  lastMessageAt: integer('last_message_at'),
  lastMessagePreview: text('last_message_preview'),
}, (table) => [
  uniqueIndex('conversations_user_pair_idx').on(table.userA, table.userB),
])

// ─── Messages ─────────────────────────────────────────────────────────────────

export const messages = sqliteTable('messages', {
  id: text('id').primaryKey(),
  conversationId: text('conversation_id').notNull().references(() => conversations.id),
  senderId: text('sender_id').notNull().references(() => users.id),
  content: text('content').notNull(),
  // 'text' | 'problem_share' | 'challenge_invite' | 'battle_invite'
  type: text('type').notNull().default('text'),
  // JSON for rich message types
  metadata: text('metadata'),
  sentAt: integer('sent_at'),
  readAt: integer('read_at'),
})

// ─── Message Reactions ────────────────────────────────────────────────────────

export const messageReactions = sqliteTable('message_reactions', {
  messageId: text('message_id').notNull().references(() => messages.id),
  userId: text('user_id').notNull().references(() => users.id),
  emoji: text('emoji').notNull(),
}, (table) => [
  primaryKey({ columns: [table.messageId, table.userId] }),
])

// ─── Challenge Completions ────────────────────────────────────────────────────

export const challengeCompletions = sqliteTable('challenge_completions', {
  id: text('id').primaryKey(),
  challengeId: text('challenge_id').notNull().references(() => weeklyChallenges.id),
  userId: text('user_id').notNull().references(() => users.id),
  problemsSolved: integer('problems_solved').notNull().default(0),
  totalProblems: integer('total_problems').notNull(),
  // 1 when all problems solved
  completed: integer('completed').notNull().default(0),
  // sum of solve durations for challenge problems
  totalTimeSeconds: integer('total_time_seconds').notNull().default(0),
  completedAt: integer('completed_at'),
  xpAwarded: integer('xp_awarded').notNull().default(0),
}, (table) => [
  uniqueIndex('challenge_completions_challenge_user_idx').on(table.challengeId, table.userId),
])

// ─── API Tokens (personal access tokens for browser extension) ───────────────

export const apiTokens = sqliteTable('api_tokens', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().references(() => users.id),
  tokenHash: text('token_hash').notNull().unique(),
  label: text('label').notNull(),
  createdAt: integer('created_at'),
  lastUsedAt: integer('last_used_at'),
})

// ─── MCQ Attempts ─────────────────────────────────────────────────────────────

export const mcqAttempts = sqliteTable('mcq_attempts', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().references(() => users.id),
  problemId: text('problem_id').notNull().references(() => problems.id),
  // which option the user picked (0-3)
  selectedIndex: integer('selected_index').notNull(),
  // 0 = wrong, 1 = correct
  isCorrect: integer('is_correct').notNull(),
  attemptedAt: integer('attempted_at'),
})

// ─── YouTube catalog (shared across users, refreshed from the Data API) ──────
// Metadata is re-fetched when older than the staleness window so stored API
// data never goes long without a refresh (YouTube API Services policy).

export const ytPlaylists = sqliteTable('yt_playlists', {
  id: text('id').primaryKey(),
  channelId: text('channel_id').notNull(),
  channelTitle: text('channel_title').notNull(),
  title: text('title').notNull(),
  description: text('description'),
  thumbnailUrl: text('thumbnail_url'),
  fetchedAt: integer('fetched_at').notNull(),
})

export const ytVideos = sqliteTable('yt_videos', {
  id: text('id').primaryKey(),
  channelId: text('channel_id'),
  title: text('title').notNull(),
  durationSeconds: integer('duration_seconds').notNull().default(0),
  thumbnailUrl: text('thumbnail_url'),
  // 'available' | 'not_embeddable' | 'unavailable' (private / deleted)
  availability: text('availability').notNull().default('available'),
  fetchedAt: integer('fetched_at').notNull(),
})

export const ytPlaylistItems = sqliteTable('yt_playlist_items', {
  playlistId: text('playlist_id').notNull().references(() => ytPlaylists.id),
  videoId: text('video_id').notNull().references(() => ytVideos.id),
  position: integer('position').notNull(),
}, (table) => [
  primaryKey({ columns: [table.playlistId, table.videoId] }),
])

// ─── Per-user learning state ─────────────────────────────────────────────────

export const userPlaylists = sqliteTable('user_playlists', {
  userId: text('user_id').notNull().references(() => users.id),
  playlistId: text('playlist_id').notNull().references(() => ytPlaylists.id),
  // Subject id shared with problems.subject ('java', 'oops', 'spring-boot', …)
  subject: text('subject').notNull(),
  addedAt: integer('added_at').notNull(),
}, (table) => [
  primaryKey({ columns: [table.userId, table.playlistId] }),
])

export const userVideoProgress = sqliteTable('user_video_progress', {
  userId: text('user_id').notNull().references(() => users.id),
  videoId: text('video_id').notNull().references(() => ytVideos.id),
  // Playlist the video was last watched from (drives "resume" per playlist)
  playlistId: text('playlist_id').references(() => ytPlaylists.id),
  positionSeconds: integer('position_seconds').notNull().default(0),
  maxPositionSeconds: integer('max_position_seconds').notNull().default(0),
  // Wall-clock seconds actually spent playing — seeking does not add to it
  watchedSeconds: integer('watched_seconds').notNull().default(0),
  completed: integer('completed').notNull().default(0),
  completedAt: integer('completed_at'),
  lastAccessedAt: integer('last_accessed_at').notNull(),
}, (table) => [
  primaryKey({ columns: [table.userId, table.videoId] }),
  index('user_video_progress_recent_idx').on(table.userId, table.lastAccessedAt),
])

// ─── Roadmap (curriculum lives in @preParena/shared; only user state is stored) ─

export const userTopicProgress = sqliteTable('user_topic_progress', {
  userId: text('user_id').notNull().references(() => users.id),
  // Roadmap topic slug from the shared curriculum, e.g. 'java-collections'
  topicId: text('topic_id').notNull(),
  // 'not_started' | 'in_progress' | 'completed'
  status: text('status').notNull().default('not_started'),
  notes: text('notes').notNull().default(''),
  completedAt: integer('completed_at'),
  updatedAt: integer('updated_at').notNull(),
}, (table) => [
  primaryKey({ columns: [table.userId, table.topicId] }),
])

export const userTopicResources = sqliteTable('user_topic_resources', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().references(() => users.id),
  topicId: text('topic_id').notNull(),
  title: text('title').notNull(),
  url: text('url').notNull(),
  createdAt: integer('created_at').notNull(),
}, (table) => [
  index('user_topic_resources_user_topic_idx').on(table.userId, table.topicId),
])

// ─── Library (videos + notes) ─────────────────────────────────────────────────
// One row per playable/viewable item. YouTube videos store only the video id;
// everything else lives in an R2 bucket and is streamed through the Worker.

export const libraryItems = sqliteTable('library_items', {
  id: text('id').primaryKey(),
  title: text('title').notNull(),
  description: text('description'),
  // free-text grouping shown as a playlist / folder, e.g. 'System Design — Arpit Bhayani'
  collection: text('collection').notNull().default('General'),
  // optional subject tag, same values as problems.subject
  subject: text('subject'),
  // 'video' | 'document'
  kind: text('kind').notNull(),
  // 'youtube' | 'r2'
  source: text('source').notNull(),
  youtubeId: text('youtube_id'),
  // logical bucket id from lib/storage.ts ('media' | 'storage'), not the bucket name
  bucket: text('bucket'),
  r2Key: text('r2_key'),
  // 'mp4' | 'webm' | 'm4v' | 'pdf' | 'md' | 'txt' | 'docx'
  fileExt: text('file_ext'),
  mimeType: text('mime_type'),
  sizeBytes: integer('size_bytes'),
  // sort order inside a collection
  position: integer('position').notNull().default(0),
  createdBy: text('created_by').references(() => users.id),
  createdAt: integer('created_at'),
}, (table) => [
  uniqueIndex('library_items_bucket_key_idx').on(table.bucket, table.r2Key),
])

export const libraryProgress = sqliteTable('library_progress', {
  userId: text('user_id').notNull().references(() => users.id),
  itemId: text('item_id').notNull().references(() => libraryItems.id),
  // last playback position for videos (seconds)
  positionSeconds: integer('position_seconds').notNull().default(0),
  durationSeconds: integer('duration_seconds'),
  // 0 | 1
  completed: integer('completed').notNull().default(0),
  updatedAt: integer('updated_at'),
}, (table) => [
  primaryKey({ columns: [table.userId, table.itemId] }),
])

// ─── Video notes (rich text + canvas, per user per video) ────────────────────
// One note per user per video, for YouTube videos and uploaded (R2) items.
// Filed under the playlist / course it was written from so it can be browsed
// by course in the Notes hub.

export const videoNotes = sqliteTable('video_notes', {
  userId: text('user_id').notNull().references(() => users.id),
  // 'youtube' | 'r2' | 'problem'
  source: text('source').notNull(),
  // YouTube video id, library_items.id for uploads, or problems.id
  videoKey: text('video_key').notNull(),
  // YouTube playlist id, or the upload's collection name
  containerId: text('container_id').notNull(),
  containerTitle: text('container_title').notNull(),
  videoTitle: text('video_title').notNull(),
  // BlockNote document (JSON array of blocks)
  doc: text('doc'),
  // Excalidraw scene JSON { elements, appState, files }
  canvas: text('canvas'),
  // Flattened text of the document, for search and previews
  plainText: text('plain_text').notNull().default(''),
  wordCount: integer('word_count').notNull().default(0),
  // number of drawn elements on the canvas
  canvasElements: integer('canvas_elements').notNull().default(0),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
}, (table) => [
  primaryKey({ columns: [table.userId, table.source, table.videoKey] }),
  index('video_notes_user_updated_idx').on(table.userId, table.updatedAt),
])
