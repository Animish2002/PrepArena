import { afterEach, describe, expect, it, vi } from 'vitest'
import { singleVideoEntryId } from '@preParena/shared'
import {
  buildVideoList,
  fetchEntrySnapshot,
  parseIsoDuration,
  parseYouTubeLink,
  YouTubeApiError,
  type RawPlaylistItem,
  type RawVideo,
} from './youtube'

const PLAYLIST_ID = 'PL9gnSGHSqcno1G3XjUbwzXHL8_EttOuKk'
const VIDEO_ID = '_oDpUs65OiA'

describe('parseYouTubeLink', () => {
  it.each([
    [`https://youtube.com/playlist?list=${PLAYLIST_ID}&si=7aiB1jRV0g9MUcNg`],
    [`https://www.youtube.com/playlist?list=${PLAYLIST_ID}`],
    [`https://m.youtube.com/watch?v=abcdefghijk&list=${PLAYLIST_ID}&index=3`],
    [`https://youtu.be/abcdefghijk?list=${PLAYLIST_ID}`],
    [`  ${PLAYLIST_ID}  `],
  ])('reads a playlist from %s', (input) => {
    expect(parseYouTubeLink(input)).toEqual({ kind: 'playlist', id: PLAYLIST_ID })
  })

  it.each([
    [`https://youtu.be/${VIDEO_ID}`],
    [`https://youtu.be/${VIDEO_ID}?si=abc123&t=42`],
    [`https://www.youtube.com/watch?v=${VIDEO_ID}`],
    [`https://m.youtube.com/watch?v=${VIDEO_ID}&t=10s`],
    [`https://youtube.com/shorts/${VIDEO_ID}`],
    [`https://www.youtube.com/embed/${VIDEO_ID}`],
    [`https://www.youtube.com/live/${VIDEO_ID}?feature=share`],
    [`https://www.youtube.com/watch?v=${VIDEO_ID}&list=RD${VIDEO_ID}&start_radio=1`],
    [VIDEO_ID],
  ])('reads a video from %s', (input) => {
    expect(parseYouTubeLink(input)).toEqual({ kind: 'video', id: VIDEO_ID })
  })

  it.each([
    ['https://youtube.com/watch?v=tooshort'],
    ['https://youtube.com/@somechannel'],
    [`https://evil.example.com/playlist?list=${PLAYLIST_ID}`],
    [`https://evil.example.com/watch?v=${VIDEO_ID}`],
    ['https://youtube.com/playlist?list=bad id!'],
    ['not a url'],
    [''],
  ])('rejects %s', (input) => {
    expect(parseYouTubeLink(input)).toBeNull()
  })
})

describe('parseIsoDuration', () => {
  it.each([
    ['PT15M33S', 933],
    ['PT1H2M3S', 3723],
    ['PT45S', 45],
    ['PT2H', 7200],
    ['P1DT1S', 86401],
    ['P0D', 0],
    ['garbage', 0],
  ])('%s → %i seconds', (iso, seconds) => {
    expect(parseIsoDuration(iso)).toBe(seconds)
  })
})

const item = (videoId: string, title = `Item ${videoId}`): RawPlaylistItem => ({
  snippet: { title },
  contentDetails: { videoId },
})

const video = (id: string, duration = 'PT10M', embeddable = true): RawVideo => ({
  id,
  snippet: {
    title: `Video ${id}`,
    channelId: 'UC1',
    channelTitle: 'Channel',
    thumbnails: { medium: { url: `https://img/${id}` } },
  },
  contentDetails: { duration },
  status: { embeddable },
})

describe('buildVideoList', () => {
  it('keeps playlist order and maps details', () => {
    const list = buildVideoList([item('b'), item('a')], [video('a'), video('b', 'PT1M')])
    expect(list.map((v) => v.id)).toEqual(['b', 'a'])
    expect(list[0]).toMatchObject({ title: 'Video b', durationSeconds: 60, availability: 'available', thumbnailUrl: 'https://img/b' })
  })

  it('marks videos missing from videos.list as unavailable (private / deleted)', () => {
    const [v] = buildVideoList([item('gone', 'Private video')], [])
    expect(v).toMatchObject({ id: 'gone', title: 'Private video', availability: 'unavailable', durationSeconds: 0 })
  })

  it('marks videos whose owner disabled embedding', () => {
    const [v] = buildVideoList([item('x')], [video('x', 'PT1M', false)])
    expect(v.availability).toBe('not_embeddable')
  })

  it('drops duplicate entries, keeping the first position', () => {
    const list = buildVideoList([item('a'), item('b'), item('a')], [video('a'), video('b')])
    expect(list.map((v) => v.id)).toEqual(['a', 'b'])
  })
})

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

describe('fetchEntrySnapshot — single video', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('wraps the video as a one-video entry using one videos.list call', async () => {
    const fetchMock = vi.fn(async (_input: string) => json({ items: [video(VIDEO_ID, 'PT12M')] }))
    vi.stubGlobal('fetch', fetchMock)

    const snapshot = await fetchEntrySnapshot('key', singleVideoEntryId(VIDEO_ID))

    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(new URL(fetchMock.mock.calls[0]![0]).pathname).toMatch(/\/videos$/)
    expect(snapshot.playlist).toMatchObject({
      id: singleVideoEntryId(VIDEO_ID),
      title: `Video ${VIDEO_ID}`,
      channelTitle: 'Channel',
      thumbnailUrl: `https://img/${VIDEO_ID}`,
    })
    expect(snapshot.videos).toEqual([expect.objectContaining({ id: VIDEO_ID, durationSeconds: 720, availability: 'available' })])
  })

  it('reports a missing / private video as 404', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json({ items: [] })))
    await expect(fetchEntrySnapshot('key', singleVideoEntryId(VIDEO_ID))).rejects.toMatchObject({ status: 404 })
  })

  it('refuses a video that cannot be embedded', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json({ items: [video(VIDEO_ID, 'PT1M', false)] })))
    await expect(fetchEntrySnapshot('key', singleVideoEntryId(VIDEO_ID))).rejects.toMatchObject({ status: 400 })
  })
})

describe('fetchEntrySnapshot — playlist', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('follows playlistItems pagination and batches video lookups', async () => {
    const calls: URL[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string) => {
        const url = new URL(input)
        calls.push(url)
        if (url.pathname.endsWith('/playlists')) {
          return json({ items: [{ id: PLAYLIST_ID, snippet: { title: 'OOP', channelId: 'UC1', channelTitle: 'Kunal' } }] })
        }
        if (url.pathname.endsWith('/playlistItems')) {
          return url.searchParams.get('pageToken')
            ? json({ items: [item('c')] })
            : json({ items: [item('a'), item('b')], nextPageToken: 'next' })
        }
        const ids = url.searchParams.get('id')!.split(',')
        return json({ items: ids.map((id) => video(id)) })
      }),
    )

    const snapshot = await fetchEntrySnapshot('key', PLAYLIST_ID)

    expect(snapshot.playlist).toMatchObject({ id: PLAYLIST_ID, title: 'OOP', channelTitle: 'Kunal' })
    expect(snapshot.videos.map((v) => v.id)).toEqual(['a', 'b', 'c'])
    expect(calls.filter((u) => u.pathname.endsWith('/playlistItems'))).toHaveLength(2)
    expect(calls.filter((u) => u.pathname.endsWith('/videos'))).toHaveLength(1)
    expect(calls.every((u) => u.searchParams.get('key') === 'key')).toBe(true)
  })

  it('reports an exhausted quota as 429', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json({ error: { errors: [{ reason: 'quotaExceeded' }] } }, 403)))
    await expect(fetchEntrySnapshot('key', PLAYLIST_ID)).rejects.toMatchObject({ status: 429 })
  })

  it('reports a playlist with no results as 404', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json({ items: [] })))
    const err = await fetchEntrySnapshot('key', PLAYLIST_ID).catch((e: unknown) => e)
    expect(err).toBeInstanceOf(YouTubeApiError)
    expect(err).toMatchObject({ status: 404 })
  })
})
