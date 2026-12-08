import api from './api'

export type NoteSource = 'youtube' | 'r2' | 'problem'

/** Where a note belongs: the video, and the playlist / course it was written from. */
export interface NoteContext {
  source: NoteSource
  videoKey: string
  containerId: string
  containerTitle: string
  videoTitle: string
}

export interface CanvasScene {
  elements: unknown[]
  appState?: Record<string, unknown>
  files?: Record<string, unknown>
}

export interface NoteSummary extends NoteContext {
  preview: string
  wordCount: number
  canvasElements: number
  createdAt: number
  updatedAt: number
}

export interface NoteDetail extends NoteContext {
  plainText: string
  wordCount: number
  canvasElements: number
  createdAt: number
  updatedAt: number
  doc: unknown[] | null
  canvas: CanvasScene | null
}

// ─── API ──────────────────────────────────────────────────────────────────────

const path = (source: NoteSource, videoKey: string) =>
  `/api/notes/${source}/${encodeURIComponent(videoKey)}`

export async function listNotes(params: { source?: NoteSource; q?: string } = {}) {
  const qs = new URLSearchParams()
  if (params.source) qs.set('source', params.source)
  if (params.q) qs.set('q', params.q)
  const { data } = await api.get<{ notes: NoteSummary[] }>(`/api/notes${qs.size ? `?${qs}` : ''}`)
  return data.notes
}

export async function getNote(source: NoteSource, videoKey: string) {
  const { data } = await api.get<{ note: NoteDetail | null }>(path(source, videoKey))
  return data.note
}

export async function saveNote(
  ctx: NoteContext,
  body: { doc?: unknown[]; plainText?: string; canvas?: CanvasScene },
) {
  const { data } = await api.put<{ note: { wordCount: number; canvasElements: number; updatedAt: number } | null }>(
    path(ctx.source, ctx.videoKey),
    { containerId: ctx.containerId, containerTitle: ctx.containerTitle, videoTitle: ctx.videoTitle, ...body },
  )
  return data.note
}

export async function deleteNote(source: NoteSource, videoKey: string) {
  await api.delete(path(source, videoKey))
}

// ─── Linking back to the video ────────────────────────────────────────────────

export function watchUrl(n: Pick<NoteContext, 'source' | 'videoKey' | 'containerId'>, t?: number) {
  const time = t !== undefined ? Math.floor(t) : undefined
  if (n.source === 'problem') return `/problems?problem=${encodeURIComponent(n.videoKey)}`
  if (n.source === 'youtube') {
    return `/learn/${encodeURIComponent(n.containerId)}?v=${encodeURIComponent(n.videoKey)}${time !== undefined ? `&t=${time}` : ''}`
  }
  return `/learn/item/${encodeURIComponent(n.videoKey)}${time !== undefined ? `?t=${time}` : ''}`
}

export const noteUrl = (n: Pick<NoteContext, 'source' | 'videoKey'>) =>
  `/notes/${n.source}/${encodeURIComponent(n.videoKey)}`

// ─── Timestamps (stored as links "#t=<seconds>") ─────────────────────────────

export function formatTimestamp(seconds: number) {
  const s = Math.max(0, Math.floor(seconds))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const ss = String(s % 60).padStart(2, '0')
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`
}

/** "#t=754" → 754, anything else → null */
export function parseTimestampHref(href: string | null | undefined): number | null {
  const m = /^#t=(\d+)$/.exec(href ?? '')
  return m ? Number(m[1]) : null
}

// ─── Plain text of a BlockNote document (search, previews, word count) ───────

type InlineLike = { type?: string; text?: string; content?: unknown }
type BlockLike = { content?: unknown; children?: BlockLike[] }

function inlineText(content: unknown): string {
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) {
    // tables: { type: 'tableContent', rows: [{ cells: [...] }] }
    const rows = (content as { rows?: { cells?: unknown[] }[] } | null)?.rows
    if (Array.isArray(rows)) return rows.map((r) => (r.cells ?? []).map((c) => inlineText((c as { content?: unknown })?.content ?? c)).join(' ')).join('\n')
    return ''
  }
  return content
    .map((c: InlineLike) => (typeof c === 'string' ? c : c.type === 'text' ? (c.text ?? '') : inlineText(c.content)))
    .join('')
}

export function documentPlainText(blocks: unknown[]): string {
  const lines: string[] = []
  const walk = (list: BlockLike[]) => {
    for (const b of list) {
      const t = inlineText(b.content).trim()
      if (t) lines.push(t)
      if (Array.isArray(b.children) && b.children.length) walk(b.children)
    }
  }
  walk(blocks as BlockLike[])
  return lines.join('\n')
}

// ─── Interview-ready template ────────────────────────────────────────────────

/** Structure that makes a note revision- and interview-ready. */
export function interviewTemplate(topic: string): unknown[] {
  const h = (level: 2 | 3, text: string) => ({ type: 'heading', props: { level }, content: text })
  const bullet = (text: string) => ({ type: 'bulletListItem', content: text })
  const check = (text: string) => ({ type: 'checkListItem', props: { checked: false }, content: text })
  return [
    h(2, topic.length > 70 ? `${topic.slice(0, 67)}…` : topic),
    { type: 'paragraph', content: [{ type: 'text', text: 'TL;DR: ', styles: { bold: true } }, { type: 'text', text: 'one line you could say in an interview.', styles: { italic: true } }] },
    h(3, 'Key ideas'),
    bullet('What it is, in your own words'),
    bullet('Why it exists: the problem it solves'),
    bullet('How it works (draw it on the Canvas tab)'),
    h(3, 'Trade-offs'),
    {
      type: 'table',
      content: {
        type: 'tableContent',
        rows: [
          { cells: ['Pros', 'Cons'] },
          { cells: ['', ''] },
        ],
      },
    },
    h(3, 'Example'),
    { type: 'codeBlock', props: { language: 'java' }, content: '// minimal example' },
    h(3, 'Likely interview questions'),
    check('Explain it to a junior in 2 minutes'),
    check('When would you NOT use it?'),
    check('Compare it with the closest alternative'),
    h(3, 'Gotchas'),
    bullet(''),
  ]
}

/** Coding-interview structure for practice problems. */
export function problemTemplate(title: string): unknown[] {
  const h = (level: 2 | 3, text: string) => ({ type: 'heading', props: { level }, content: text })
  const bullet = (text: string) => ({ type: 'bulletListItem', content: text })
  const check = (text: string) => ({ type: 'checkListItem', props: { checked: false }, content: text })
  return [
    h(2, title.length > 70 ? `${title.slice(0, 67)}…` : title),
    { type: 'paragraph', content: [{ type: 'text', text: 'Pattern: ', styles: { bold: true } }, { type: 'text', text: 'two pointers / sliding window / DP / graph…', styles: { italic: true } }] },
    h(3, 'Approach'),
    { type: 'numberedListItem', content: 'Brute force: idea and why it is too slow' },
    { type: 'numberedListItem', content: 'Optimal: the key insight that unlocks it' },
    h(3, 'Complexity'),
    {
      type: 'table',
      content: {
        type: 'tableContent',
        rows: [
          { cells: ['Approach', 'Time', 'Space'] },
          { cells: ['Brute force', '', ''] },
          { cells: ['Optimal', '', ''] },
        ],
      },
    },
    h(3, 'Edge cases'),
    check('Empty / single element'),
    check('Duplicates, negatives, overflow'),
    h(3, 'Code'),
    { type: 'codeBlock', props: { language: 'java' }, content: '' },
    h(3, 'Mistakes I made'),
    bullet(''),
  ]
}

/** Old plain-text problem notes → editor blocks (one paragraph per line). */
export function textToBlocks(text: string): unknown[] {
  return text.split(/\r?\n/).map((line) => ({ type: 'paragraph', content: line }))
}
