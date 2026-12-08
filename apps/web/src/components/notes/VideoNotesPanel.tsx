import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import {
  IconNotes,
  IconBrush,
  IconClockPlay,
  IconTemplate,
  IconMarkdown,
  IconArrowsMaximize,
  IconArrowsMinimize,
  IconNotebook,
  IconCloudCheck,
  IconCloudUpload,
  IconCloudX,
  IconLoader2,
  IconMicrophone,
  IconPlayerStopFilled,
} from '@tabler/icons-react'
import { useTheme } from '../../context/ThemeContext'
import { feedback } from '../../store/feedbackStore'
import {
  getNote,
  interviewTemplate,
  problemTemplate,
  textToBlocks,
  saveNote,
  type CanvasScene,
  type NoteContext,
  type NoteDetail,
} from '../../lib/notes'
import type { NoteEditorHandle } from './NoteEditor'
import { sentenceCase, splitCommands, useDictation } from '../../hooks/useDictation'

const NoteEditor = lazy(() => import('./NoteEditor'))
const NoteCanvas = lazy(() => import('./NoteCanvas'))

const SAVE_DELAY_MS = 1200
type Tab = 'notes' | 'canvas'
type SaveState = 'idle' | 'pending' | 'saving' | 'saved' | 'error'

interface VideoNotesPanelProps {
  ctx: NoteContext
  /** Video playhead, for "Insert timestamp" (omit for documents) */
  getCurrentTime?: () => number
  /** Jump the video when a timestamp in the notes is clicked */
  onTimestamp?: (seconds: number) => void
  /** 'panel' sits under a player; 'page' fills the Notes hub view; 'drawer' fits the problem drawer */
  variant?: 'panel' | 'page' | 'drawer'
  /** Plain text to start from when no note exists yet (old problem notes) */
  seedText?: string
  /** Called after each successful save */
  onSaved?: (info: { wordCount: number; canvasElements: number } | null) => void
}

function wordMilestone(key: string, words: number) {
  const flag = `preparena_note_words_${key}`
  for (const m of [300, 100]) {
    if (words >= m && Number(localStorage.getItem(flag) ?? 0) < m) {
      localStorage.setItem(flag, String(m))
      feedback.push({
        tone: 'win',
        title: m === 100 ? 'Notes taking shape' : 'Interview-ready depth',
        detail: `${words} words written for this video.`,
        badge: `${m}+ words`,
        duration: 3500,
      })
      return
    }
  }
}

export default function VideoNotesPanel({
  ctx,
  getCurrentTime,
  onTimestamp,
  variant = 'panel',
  onSaved,
  seedText,
}: VideoNotesPanelProps) {
  const { theme } = useTheme()
  const dark = theme === 'dark'
  const [loaded, setLoaded] = useState<NoteDetail | null | undefined>(undefined)
  const [tab, setTab] = useState<Tab>('notes')
  const [expanded, setExpanded] = useState(false)
  const [state, setState] = useState<SaveState>('idle')
  const [error, setError] = useState<string | null>(null)
  const editorRef = useRef<NoteEditorHandle>(null)

  // ── voice typing ──────────────────────────────────────────────────────────
  const [lang, setLang] = useState(() => localStorage.getItem('preparena_dictation_lang') ?? 'en-IN')
  const dictation = useDictation({
    lang,
    onFinal: (transcript) => {
      for (const piece of splitCommands(transcript)) {
        if ('command' in piece) {
          editorRef.current?.newBlock(
            piece.command === 'bullet' ? 'bulletListItem' : piece.command === 'heading' ? 'heading' : 'paragraph',
          )
        } else {
          editorRef.current?.insertText(`${sentenceCase(piece.text)} `)
        }
      }
    },
  })
  useEffect(() => {
    if (dictation.error) feedback.push({ tone: 'warn', title: 'Voice typing', detail: dictation.error, duration: 5000 })
  }, [dictation.error])
  // the canvas has no cursor to type into
  useEffect(() => {
    if (tab === 'canvas' && dictation.listening) dictation.stop()
  }, [tab, dictation])

  // Latest content (also used to re-seed editors when switching to full screen)
  const latestDoc = useRef<unknown[] | null>(null)
  const latestCanvas = useRef<CanvasScene | null>(null)
  const pending = useRef<{ doc?: unknown[]; plainText?: string; canvas?: CanvasScene }>({})
  const timer = useRef<number | undefined>(undefined)
  const ctxRef = useRef(ctx)
  ctxRef.current = ctx
  const noteKey = `${ctx.source}:${ctx.videoKey}`

  useEffect(() => {
    let cancelled = false
    setLoaded(undefined)
    getNote(ctx.source, ctx.videoKey)
      .then((n) => {
        if (cancelled) return
        latestDoc.current = n?.doc ?? null
        latestCanvas.current = n?.canvas ?? null
        // First open of a problem with old plain notes: carry them over and save
        if (!n && seedText?.trim()) {
          const doc = textToBlocks(seedText)
          latestDoc.current = doc
          pending.current = { doc, plainText: seedText }
          timer.current = window.setTimeout(() => void flush(), SAVE_DELAY_MS)
        }
        setLoaded(n)
      })
      .catch(() => !cancelled && setLoaded(null))
    return () => {
      cancelled = true
    }
    // seedText is read once per note
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ctx.source, ctx.videoKey])

  const flush = useCallback(async () => {
    window.clearTimeout(timer.current)
    const body = pending.current
    if (!Object.keys(body).length) return
    pending.current = {}
    setState('saving')
    try {
      const saved = await saveNote(ctxRef.current, body)
      setState('saved')
      setError(null)
      if (saved) wordMilestone(`${ctxRef.current.source}:${ctxRef.current.videoKey}`, saved.wordCount)
      onSaved?.(saved)
    } catch (err) {
      // keep the unsaved changes for the next attempt
      pending.current = { ...body, ...pending.current }
      const e = err as { response?: { status?: number; data?: { error?: string } } }
      const msg = e.response?.data?.error ?? 'Could not save, will retry on your next change'
      setState('error')
      setError(msg)
      if (e.response?.status === 413) feedback.push({ tone: 'fail', title: 'Note not saved', detail: msg, duration: 6000 })
    }
  }, [onSaved])

  const schedule = useCallback(
    (part: { doc?: unknown[]; plainText?: string; canvas?: CanvasScene }) => {
      pending.current = { ...pending.current, ...part }
      setState('pending')
      window.clearTimeout(timer.current)
      timer.current = window.setTimeout(() => void flush(), SAVE_DELAY_MS)
    },
    [flush],
  )

  // Save when leaving: unmount (switching videos), tab hidden, page closed
  useEffect(() => {
    const onHide = () => document.visibilityState === 'hidden' && void flush()
    document.addEventListener('visibilitychange', onHide)
    window.addEventListener('pagehide', flush)
    return () => {
      document.removeEventListener('visibilitychange', onHide)
      window.removeEventListener('pagehide', flush)
      void flush()
    }
  }, [flush])

  // Esc leaves full screen
  useEffect(() => {
    if (!expanded) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setExpanded(false)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [expanded])

  const onDoc = useCallback(
    (doc: unknown[], plainText: string) => {
      latestDoc.current = doc
      schedule({ doc, plainText })
    },
    [schedule],
  )
  const onCanvas = useCallback(
    (scene: CanvasScene) => {
      latestCanvas.current = scene
      schedule({ canvas: scene })
    },
    [schedule],
  )

  const exportMarkdown = () => {
    const md = editorRef.current?.toMarkdown() ?? ''
    const header = `# ${ctx.videoTitle}\n\n_${ctx.containerTitle}_\n\n`
    const blob = new Blob([header + md], { type: 'text/markdown;charset=utf-8' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `${ctx.videoTitle.replace(/[^\w\s-]+/g, '').trim().slice(0, 80) || 'notes'}.md`
    a.click()
    URL.revokeObjectURL(a.href)
  }

  const statusView = {
    idle: null,
    pending: <span className="flex items-center gap-1 text-(--color-text-secondary)"><IconCloudUpload size={13} /> Unsaved</span>,
    saving: <span className="flex items-center gap-1 text-(--color-text-secondary)"><IconLoader2 size={13} className="animate-spin" /> Saving…</span>,
    saved: <span className="flex items-center gap-1 text-emerald-500"><IconCloudCheck size={13} /> Saved</span>,
    error: <span className="flex items-center gap-1 text-red-500" title={error ?? ''}><IconCloudX size={13} /> Not saved</span>,
  }[state]

  const toolBtn =
    'flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-(--color-text-secondary) hover:text-(--color-text-primary) hover:bg-(--color-bg) transition-colors'

  const body = (full: boolean) => (
    <div
      className={`flex flex-col bg-(--color-surface) border border-(--color-border) overflow-hidden ${
        full ? 'h-full rounded-none sm:rounded-2xl' : 'rounded-2xl'
      }`}
    >
      {/* header */}
      <div className="@container flex items-center gap-1 px-2 sm:px-3 py-2 border-b border-(--color-border)">
        <div className="flex p-0.5 rounded-xl bg-(--color-bg) border border-(--color-border) mr-1">
          {(['notes', 'canvas'] as const).map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`relative flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                tab === t ? 'text-(--color-text-primary)' : 'text-(--color-text-secondary) hover:text-(--color-text-primary)'
              }`}
            >
              {tab === t && (
                <motion.span
                  layoutId={`notes-tab-${noteKey}-${full ? 'f' : 'p'}`}
                  className="absolute inset-0 rounded-lg bg-(--color-surface) shadow-sm border border-(--color-border)"
                  transition={{ type: 'spring', damping: 30, stiffness: 400 }}
                />
              )}
              <span className="relative flex items-center gap-1.5">
                {t === 'notes' ? <IconNotes size={14} /> : <IconBrush size={14} />}
                {t === 'notes' ? 'Notes' : 'Canvas'}
              </span>
            </button>
          ))}
        </div>

        {tab === 'notes' && (
          <>
            {getCurrentTime && (
              <button className={toolBtn} aria-label="Timestamp" onClick={() => editorRef.current?.insertTimestamp(getCurrentTime())} title="Insert the current video time as a clickable link">
                <IconClockPlay size={14} /> <span className="hidden @xl:inline">Timestamp</span>
              </button>
            )}
            <button
              className={toolBtn}
              aria-label="Template"
              onClick={() =>
                editorRef.current?.insertBlocks(
                  ctx.source === 'problem' ? problemTemplate(ctx.videoTitle) : interviewTemplate(ctx.videoTitle),
                )
              }
              title="Insert an interview-ready structure"
            >
              <IconTemplate size={14} /> <span className="hidden @3xl:inline">Template</span>
            </button>
            {dictation.supported && (
              <button
                className={`${toolBtn} ${dictation.listening ? '!text-red-500 bg-red-500/10' : ''}`}
                aria-label={dictation.listening ? 'Stop dictation' : 'Dictate'}
                onClick={() => (dictation.listening ? dictation.stop() : dictation.start())}
                title={
                  dictation.listening
                    ? 'Stop voice typing'
                    : 'Voice typing: speak and it types at your cursor. Say "next point", "new paragraph" or "heading" to structure. Audio is transcribed by your browser’s speech service.'
                }
              >
                {dictation.listening ? <IconPlayerStopFilled size={14} /> : <IconMicrophone size={14} />}
                <span className="hidden @xl:inline">{dictation.listening ? 'Stop' : 'Dictate'}</span>
              </button>
            )}
            <button className={toolBtn} aria-label="Export" onClick={exportMarkdown} title="Download as Markdown">
              <IconMarkdown size={14} /> <span className="hidden @3xl:inline">Export</span>
            </button>
          </>
        )}

        <div className="flex-1" />
        <span className="text-[11px] mr-1 whitespace-nowrap">{statusView}</span>
        {variant !== 'page' && (
          <Link to="/notes" className={toolBtn} aria-label="All notes" title="All my notes">
            <IconNotebook size={14} /> <span className="hidden @3xl:inline">All notes</span>
          </Link>
        )}
        <button
          className={toolBtn}
          onClick={() => {
            void flush()
            setExpanded((v) => !v)
          }}
          title={full ? 'Exit full screen (Esc)' : 'Full screen'}
          aria-label={full ? 'Exit full screen' : 'Full screen'}
        >
          {full ? <IconArrowsMinimize size={14} /> : <IconArrowsMaximize size={14} />}
        </button>
      </div>

      {/* content */}
      <div
        className={`relative ${
          full
            ? 'flex-1 min-h-0'
            : variant === 'page'
              ? 'h-[calc(100dvh-15rem)] min-h-[480px]'
              : variant === 'drawer'
                ? 'h-[420px]'
                : 'h-[460px] sm:h-[520px]'
        }`}
      >
        {loaded === undefined ? (
          <div className="absolute inset-0 flex items-center justify-center">
            <IconLoader2 size={22} className="animate-spin text-(--color-accent)" />
          </div>
        ) : (
          <Suspense
            fallback={
              <div className="absolute inset-0 flex items-center justify-center">
                <IconLoader2 size={22} className="animate-spin text-(--color-accent)" />
              </div>
            }
          >
            {/* live transcript while dictating */}
            <AnimatePresence>
              {dictation.listening && tab === 'notes' && (
                <motion.div
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 12 }}
                  className="absolute z-10 bottom-3 left-1/2 -translate-x-1/2 w-[min(92%,560px)] flex items-center gap-3 px-3 py-2 rounded-2xl bg-zinc-950/90 text-white border border-white/10 backdrop-blur shadow-2xl"
                >
                  <span className="relative flex w-8 h-8 shrink-0 items-center justify-center rounded-full bg-red-500">
                    <span className="absolute inset-0 rounded-full bg-red-500 animate-ping opacity-60" />
                    <IconMicrophone size={16} className="relative" />
                  </span>
                  <p className="flex-1 min-w-0 text-xs leading-snug line-clamp-2 text-white/80">
                    {dictation.interim || 'Listening… say “next point” for a bullet, “new paragraph”, or “heading”.'}
                  </p>
                  <select
                    value={lang}
                    onChange={(e) => {
                      setLang(e.target.value)
                      localStorage.setItem('preparena_dictation_lang', e.target.value)
                      dictation.stop()
                    }}
                    aria-label="Dictation language"
                    className="shrink-0 text-[11px] bg-white/10 border-0 rounded-lg px-1.5 py-1 text-white"
                  >
                    <option value="en-IN">English (India)</option>
                    <option value="en-US">English (US)</option>
                    <option value="hi-IN">Hindi</option>
                  </select>
                  <button onClick={dictation.stop} className="shrink-0 px-2.5 py-1 rounded-lg bg-white text-zinc-900 text-xs font-semibold">
                    Stop
                  </button>
                </motion.div>
              )}
            </AnimatePresence>
            {/* both stay mounted so switching tabs keeps undo history */}
            <div className={`absolute inset-0 overflow-y-auto py-4 ${tab === 'notes' ? '' : 'invisible'}`}>
              <NoteEditor
                ref={editorRef}
                initial={latestDoc.current}
                dark={dark}
                onChange={onDoc}
                onTimestampClick={onTimestamp}
              />
            </div>
            {tab === 'canvas' && <NoteCanvas initial={latestCanvas.current} dark={dark} onChange={onCanvas} />}
          </Suspense>
        )}
      </div>
    </div>
  )

  return (
    <>
      {!expanded && body(false)}
      {expanded &&
        createPortal(
          <AnimatePresence>
            <motion.div
              initial={{ opacity: 0, scale: 0.98 }}
              animate={{ opacity: 1, scale: 1 }}
              className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm sm:p-4"
            >
              {body(true)}
            </motion.div>
          </AnimatePresence>,
          document.body,
        )}
      {expanded && (
        <div className="rounded-2xl border border-dashed border-(--color-border) p-4 text-xs text-(--color-text-secondary)">
          Notes are open in full screen. Press Esc to bring them back here.
        </div>
      )}
    </>
  )
}
