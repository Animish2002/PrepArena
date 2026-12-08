import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { IconArrowLeft, IconPlayerPlay, IconTrash, IconBrandYoutube, IconFolder, IconCode } from '@tabler/icons-react'
import VideoNotesPanel from '../components/notes/VideoNotesPanel'
import { deleteNote, getNote, watchUrl, type NoteDetail, type NoteSource } from '../lib/notes'
import { feedback } from '../store/feedbackStore'

/** One note on its own page: read, edit, draw; timestamps open the video there. */
export default function NoteViewPage() {
  const { source = 'youtube', videoKey = '' } = useParams<{ source: NoteSource; videoKey: string }>()
  const navigate = useNavigate()
  const [note, setNote] = useState<NoteDetail | null | undefined>(undefined)

  useEffect(() => {
    getNote(source, videoKey)
      .then(setNote)
      .catch(() => setNote(null))
  }, [source, videoKey])

  if (note === undefined) {
    return <div className="max-w-6xl h-96 rounded-2xl bg-(--color-surface) border border-(--color-border) animate-pulse" />
  }
  if (note === null) {
    return (
      <div className="max-w-xl mx-auto text-center py-20 space-y-3">
        <p className="text-sm text-(--color-text-secondary)">This note doesn’t exist (it may have been emptied or deleted).</p>
        <Link to="/notes" className="text-sm font-medium text-(--color-accent)">
          Back to all notes
        </Link>
      </div>
    )
  }

  const remove = () => {
    const id = feedback.push({
      tone: 'warn',
      title: 'Delete this note?',
      detail: `Notes and canvas for “${note.videoTitle}” will be gone for good.`,
      duration: 0,
      actions: [
        { label: 'Keep it', variant: 'primary', onClick: () => feedback.dismiss(id) },
        {
          label: 'Delete',
          variant: 'danger',
          onClick: async () => {
            feedback.dismiss(id)
            await deleteNote(source, videoKey).catch(() => {})
            navigate('/notes', { replace: true })
          },
        },
      ],
    })
  }

  return (
    <div className="max-w-6xl space-y-4">
      <Link to="/notes" className="inline-flex items-center gap-1.5 text-sm text-(--color-text-secondary) hover:text-(--color-text-primary)">
        <IconArrowLeft size={16} /> All notes
      </Link>

      <div className="flex flex-col sm:flex-row sm:items-end gap-3">
        <div className="flex-1 min-w-0">
          <p className="flex items-center gap-1.5 text-xs text-(--color-text-secondary)">
            {note.source === 'youtube' ? (
              <IconBrandYoutube size={14} className="text-red-500" />
            ) : note.source === 'problem' ? (
              <IconCode size={14} className="text-emerald-500" />
            ) : (
              <IconFolder size={14} className="text-(--color-accent)" />
            )}
            <span className="truncate">{note.containerTitle}</span>
          </p>
          <h1 className="text-xl sm:text-2xl font-bold text-(--color-text-primary) leading-snug mt-1">{note.videoTitle}</h1>
        </div>
        <div className="flex gap-2 shrink-0">
          <Link
            to={watchUrl(note)}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-(--color-accent) text-white text-sm font-semibold hover:opacity-90"
          >
            {note.source === 'problem' ? <IconCode size={15} /> : <IconPlayerPlay size={15} />}
            {note.source === 'problem' ? 'Open problem' : 'Watch video'}
          </Link>
          <button
            onClick={remove}
            aria-label="Delete note"
            title="Delete note"
            className="p-2 rounded-xl border border-(--color-border) text-(--color-text-secondary) hover:text-red-500 hover:border-red-500/40"
          >
            <IconTrash size={16} />
          </button>
        </div>
      </div>

      <VideoNotesPanel
        variant="page"
        ctx={{
          source: note.source,
          videoKey: note.videoKey,
          containerId: note.containerId,
          containerTitle: note.containerTitle,
          videoTitle: note.videoTitle,
        }}
        // a timestamp here opens the video at that moment
        onTimestamp={(t) => navigate(watchUrl(note, t))}
      />
    </div>
  )
}
