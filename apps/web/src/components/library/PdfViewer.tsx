import { useEffect, useMemo, useRef, useState } from 'react'
import { Document, Page, pdfjs } from 'react-pdf'
import 'react-pdf/dist/Page/AnnotationLayer.css'
import 'react-pdf/dist/Page/TextLayer.css'
import { IconMinus, IconPlus, IconArrowsHorizontal } from '@tabler/icons-react'
import ViewerToolbar from './ViewerToolbar'

// Must be set in the same module that renders <Document> (react-pdf docs).
pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString()

// Range requests only: big scanned notes (50 MB+) load page by page instead of
// downloading the whole file up front.
const PDF_OPTIONS = { disableAutoFetch: true, disableStream: true }

const ZOOMS = [0.5, 0.75, 1, 1.25, 1.5, 2, 3]

interface PdfViewerProps {
  url: string
  downloadUrl: string
  title: string
}

export default function PdfViewer({ url, downloadUrl, title }: PdfViewerProps) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  const [numPages, setNumPages] = useState(0)
  const [ratio, setRatio] = useState(1.414) // A4 until the first page tells us
  const [zoom, setZoom] = useState(1)
  const [page, setPage] = useState(1)
  const [error, setError] = useState<string | null>(null)
  const file = useMemo(() => ({ url }), [url])

  // fit pages to the container width
  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    const ro = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const pageWidth = Math.max(200, Math.min(width - 24, 1000) * zoom)

  // track the page in view for the indicator
  useEffect(() => {
    const root = scrollRef.current
    if (!root || !numPages) return
    const io = new IntersectionObserver(
      (entries) => {
        const best = entries.filter((e) => e.isIntersecting).sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0]
        if (best) setPage(Number((best.target as HTMLElement).dataset.page))
      },
      { root, threshold: [0.25, 0.5, 0.75] },
    )
    root.querySelectorAll('[data-page]').forEach((el) => io.observe(el))
    return () => io.disconnect()
  }, [numPages])

  const goTo = (n: number) => {
    const p = Math.min(Math.max(1, n), numPages)
    scrollRef.current?.querySelector(`[data-page="${p}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  return (
    <div className="flex flex-col h-full rounded-2xl border border-(--color-border) bg-(--color-surface) overflow-hidden">
      <ViewerToolbar title={title} badge="PDF" downloadUrl={downloadUrl} openUrl={url}>
        {numPages > 0 && (
          <div className="flex items-center gap-1 text-xs text-(--color-text-secondary)">
            <input
              type="number"
              min={1}
              max={numPages}
              value={page}
              onChange={(e) => goTo(Number(e.target.value))}
              aria-label="Page"
              className="w-12 px-1.5 py-1 rounded-md border text-center text-xs tabular-nums"
            />
            <span className="tabular-nums">/ {numPages}</span>
          </div>
        )}
        <div className="flex items-center rounded-lg border border-(--color-border) overflow-hidden">
          <ToolBtn label="Zoom out" onClick={() => setZoom((z) => ZOOMS[Math.max(0, ZOOMS.indexOf(z) - 1)] ?? z)}>
            <IconMinus size={14} />
          </ToolBtn>
          <button
            onClick={() => setZoom(1)}
            title="Fit width"
            className="px-1.5 h-7 text-[11px] font-semibold tabular-nums text-(--color-text-secondary) hover:text-(--color-text-primary) flex items-center gap-1"
          >
            {zoom === 1 ? <IconArrowsHorizontal size={13} /> : `${Math.round(zoom * 100)}%`}
          </button>
          <ToolBtn
            label="Zoom in"
            onClick={() => setZoom((z) => ZOOMS[Math.min(ZOOMS.length - 1, ZOOMS.indexOf(z) + 1)] ?? z)}
          >
            <IconPlus size={14} />
          </ToolBtn>
        </div>
      </ViewerToolbar>

      <div ref={scrollRef} className="flex-1 overflow-auto bg-(--color-bg) px-3 py-4">
        {error ? (
          <p className="text-center text-sm text-red-500 py-10">{error}</p>
        ) : (
          width > 0 && (
            <Document
              file={file}
              options={PDF_OPTIONS}
              // react-pdf v11 suspends by default; a page loading mid-scroll
              // would then blank the whole viewer via the parent <Suspense>.
              // Use the classic loading/error props instead (Pages inherit it).
              suspense={false}
              onLoadSuccess={async (pdf) => {
                setNumPages(pdf.numPages)
                const first = await pdf.getPage(1)
                const vp = first.getViewport({ scale: 1 })
                setRatio(vp.height / vp.width)
              }}
              onLoadError={(e) => setError(`Could not open this PDF (${e.message})`)}
              loading={<Spinner />}
              className="flex flex-col items-center gap-4"
            >
              {Array.from({ length: numPages }, (_, i) => (
                <LazyPage key={i + 1} n={i + 1} width={pageWidth} height={pageWidth * ratio} root={scrollRef} />
              ))}
            </Document>
          )
        )}
      </div>
    </div>
  )
}

/** Renders a page only once it nears the viewport; keeps a sized placeholder otherwise. */
function LazyPage({
  n,
  width,
  height,
  root,
}: {
  n: number
  width: number
  height: number
  root: React.RefObject<HTMLDivElement | null>
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [visible, setVisible] = useState(n <= 2)

  useEffect(() => {
    const el = ref.current
    if (!el || visible) return
    const io = new IntersectionObserver(([e]) => e.isIntersecting && setVisible(true), {
      root: root.current,
      rootMargin: '800px 0px',
    })
    io.observe(el)
    return () => io.disconnect()
  }, [visible, root])

  return (
    <div
      ref={ref}
      data-page={n}
      className="relative shadow-md rounded-sm overflow-hidden bg-white shrink-0"
      style={{ width, minHeight: height }}
    >
      {visible ? (
        <Page pageNumber={n} width={width} loading={<div style={{ height }} />} renderAnnotationLayer renderTextLayer />
      ) : (
        <div style={{ height }} />
      )}
      <span className="absolute bottom-1.5 right-2 text-[10px] text-zinc-400 tabular-nums">{n}</span>
    </div>
  )
}

function ToolBtn({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      title={label}
      aria-label={label}
      className="w-7 h-7 flex items-center justify-center text-(--color-text-secondary) hover:text-(--color-text-primary) hover:bg-(--color-bg)"
    >
      {children}
    </button>
  )
}

function Spinner() {
  return (
    <div className="flex justify-center py-16">
      <div className="w-8 h-8 border-2 border-(--color-accent) border-t-transparent rounded-full animate-spin" />
    </div>
  )
}
