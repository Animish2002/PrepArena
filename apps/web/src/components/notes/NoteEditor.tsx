import { forwardRef, useImperativeHandle } from 'react'
import '@blocknote/core/fonts/inter.css'
import '@blocknote/mantine/style.css'
import { useCreateBlockNote } from '@blocknote/react'
import { BlockNoteView } from '@blocknote/mantine'
import type { PartialBlock } from '@blocknote/core'
import { documentPlainText, formatTimestamp, parseTimestampHref } from '../../lib/notes'

export interface NoteEditorHandle {
  insertTimestamp: (seconds: number) => void
  insertBlocks: (blocks: unknown[]) => void
  toMarkdown: () => string
  isEmpty: () => boolean
  /** Dictation: type text at the cursor */
  insertText: (text: string) => void
  /** Dictation: start a new block after the current one and move into it */
  newBlock: (type: 'paragraph' | 'bulletListItem' | 'heading') => void
}

interface NoteEditorProps {
  initial: unknown[] | null
  dark: boolean
  onChange: (doc: unknown[], plainText: string) => void
  onTimestampClick?: (seconds: number) => void
  editable?: boolean
}

/**
 * Notion-style block editor (BlockNote): "/" opens the block menu (headings,
 * bullets, checklists, tables, code, quotes, images by URL…), select text for
 * the formatting toolbar, drag blocks by the ⋮⋮ handle.
 */
const NoteEditor = forwardRef<NoteEditorHandle, NoteEditorProps>(function NoteEditor(
  { initial, dark, onChange, onTimestampClick, editable = true },
  ref,
) {
  const editor = useCreateBlockNote({
    initialContent: initial && initial.length ? (initial as PartialBlock[]) : undefined,
  })

  useImperativeHandle(
    ref,
    () => ({
      insertTimestamp(seconds) {
        editor.focus()
        editor.insertInlineContent([
          { type: 'link', href: `#t=${Math.floor(seconds)}`, content: `⏱ ${formatTimestamp(seconds)}` },
          ' ',
        ])
      },
      insertBlocks(blocks) {
        const ref = editor.getTextCursorPosition().block
        editor.insertBlocks(blocks as PartialBlock[], ref, 'after')
      },
      toMarkdown: () => editor.blocksToMarkdownLossy(editor.document),
      isEmpty: () => documentPlainText(editor.document).trim().length === 0,
      insertText(text) {
        editor.focus()
        editor.insertInlineContent(text)
      },
      newBlock(type) {
        editor.focus()
        const current = editor.getTextCursorPosition().block
        const [created] = editor.insertBlocks(
          [type === 'heading' ? { type: 'heading', props: { level: 3 } } : { type }],
          current,
          'after',
        )
        if (created) editor.setTextCursorPosition(created, 'end')
      },
    }),
    [editor],
  )

  return (
    <div
      className="pa-note-editor"
      // Timestamp links jump the video instead of navigating
      onClickCapture={(e) => {
        const a = (e.target as HTMLElement).closest('a')
        const t = parseTimestampHref(a?.getAttribute('href'))
        if (t !== null) {
          e.preventDefault()
          e.stopPropagation()
          onTimestampClick?.(t)
        }
      }}
    >
      <BlockNoteView
        editor={editor}
        editable={editable}
        theme={dark ? 'dark' : 'light'}
        onChange={() => {
          const doc = editor.document
          onChange(doc as unknown[], documentPlainText(doc as unknown[]))
        }}
      />
    </div>
  )
})

export default NoteEditor
