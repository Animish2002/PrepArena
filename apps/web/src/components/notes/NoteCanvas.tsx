import { useMemo, useRef } from 'react'
import { Excalidraw } from '@excalidraw/excalidraw'
import '@excalidraw/excalidraw/index.css'
import type { CanvasScene } from '../../lib/notes'

// Fonts are self-hosted in /public/excalidraw/fonts (no CDN dependency)
;(window as unknown as { EXCALIDRAW_ASSET_PATH: string }).EXCALIDRAW_ASSET_PATH = '/excalidraw/'

type El = { id: string; version: number; isDeleted?: boolean; type?: string; fileId?: string | null }

interface NoteCanvasProps {
  initial: CanvasScene | null
  dark: boolean
  onChange: (scene: CanvasScene) => void
}

/** Saved view settings; everything else in appState is session-only. */
const KEEP_APP_STATE = ['viewBackgroundColor', 'scrollX', 'scrollY', 'zoom', 'gridModeEnabled'] as const

/**
 * Excalidraw whiteboard: freehand pen, shapes, arrows, text, sticky notes,
 * images, mind maps / trees. Calls onChange only when the drawing changes,
 * not on every pointer move.
 */
export default function NoteCanvas({ initial, dark, onChange }: NoteCanvasProps) {
  const lastSig = useRef<string | null>(null)

  const initialData = useMemo(
    () => ({
      elements: (initial?.elements ?? []) as never[],
      appState: { ...(initial?.appState ?? {}), collaborators: new Map() } as never,
      files: (initial?.files ?? {}) as never,
      scrollToContent: !initial?.appState,
    }),
    // only on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  )

  return (
    <div className="absolute inset-0">
      <Excalidraw
        initialData={initialData}
        theme={dark ? 'dark' : 'light'}
        UIOptions={{
          canvasActions: { loadScene: false, saveToActiveFile: false, toggleTheme: false },
        }}
        onChange={(elements, appState, files) => {
          const els = elements as unknown as El[]
          // cheap change signature: ids + versions of live elements
          const live = els.filter((e) => !e.isDeleted)
          const sig = `${live.length}:${live.reduce((s, e) => s + e.version, 0)}:${(appState as { viewBackgroundColor?: string }).viewBackgroundColor}`
          if (lastSig.current === null) {
            lastSig.current = sig
            return
          }
          if (sig === lastSig.current) return
          lastSig.current = sig

          const usedFiles = new Set(live.filter((e) => e.type === 'image' && e.fileId).map((e) => e.fileId as string))
          const keptFiles: Record<string, unknown> = {}
          for (const [id, f] of Object.entries(files as Record<string, unknown>)) if (usedFiles.has(id)) keptFiles[id] = f

          const keptState: Record<string, unknown> = {}
          for (const k of KEEP_APP_STATE) keptState[k] = (appState as unknown as Record<string, unknown>)[k]

          onChange({ elements: live, appState: keptState, files: keptFiles })
        }}
      />
    </div>
  )
}
