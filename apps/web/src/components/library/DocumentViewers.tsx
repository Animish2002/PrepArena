import { useEffect, useState } from 'react'
import ReactMarkdown from 'react-markdown'
import rehypeHighlight from 'rehype-highlight'
import remarkGfm from 'remark-gfm'
import 'highlight.js/styles/github-dark.min.css'
import { IconTextWrap, IconTextSize } from '@tabler/icons-react'
import ViewerToolbar from './ViewerToolbar'

// Reading styles shared by the Markdown and Word viewers.
export const PROSE = `
  text-[15px] sm:text-base leading-7 text-(--color-text-primary) break-words
  [&_h1]:text-2xl [&_h1]:font-bold [&_h1]:mt-8 [&_h1]:mb-3 [&_h1:first-child]:mt-0
  [&_h2]:text-xl [&_h2]:font-bold [&_h2]:mt-7 [&_h2]:mb-2.5 [&_h2]:pb-1.5 [&_h2]:border-b [&_h2]:border-(--color-border)
  [&_h3]:text-lg [&_h3]:font-semibold [&_h3]:mt-6 [&_h3]:mb-2
  [&_h4]:font-semibold [&_h4]:mt-5 [&_h4]:mb-1.5
  [&_p]:my-3
  [&_ul]:list-disc [&_ul]:pl-6 [&_ul]:my-3 [&_ol]:list-decimal [&_ol]:pl-6 [&_ol]:my-3 [&_li]:my-1
  [&_li>p]:my-1
  [&_.contains-task-list]:list-none [&_.contains-task-list]:pl-1 [&_.task-list-item_input]:mr-2 [&_.task-list-item_input]:accent-(--color-accent)
  [&_code]:bg-(--color-bg) [&_code]:text-(--color-accent) [&_code]:px-1.5 [&_code]:py-0.5 [&_code]:rounded-md [&_code]:text-[0.85em] [&_code]:font-mono
  [&_pre]:rounded-xl [&_pre]:overflow-x-auto [&_pre]:my-4 [&_pre]:text-sm [&_pre]:!bg-[#0d1117]
  [&_pre_code]:bg-transparent [&_pre_code]:text-inherit [&_pre_code]:p-4 [&_pre_code]:block
  [&_strong]:font-semibold
  [&_blockquote]:border-l-4 [&_blockquote]:border-(--color-accent) [&_blockquote]:bg-(--color-accent)/5 [&_blockquote]:pl-4 [&_blockquote]:pr-3 [&_blockquote]:py-1 [&_blockquote]:my-4 [&_blockquote]:rounded-r-lg [&_blockquote]:text-(--color-text-secondary)
  [&_hr]:border-(--color-border) [&_hr]:my-6
  [&_table]:block [&_table]:w-full [&_table]:overflow-x-auto [&_table]:text-sm [&_table]:my-4 [&_table]:border-collapse
  [&_th]:text-left [&_th]:px-3 [&_th]:py-2 [&_th]:border [&_th]:border-(--color-border) [&_th]:bg-(--color-bg) [&_th]:font-semibold
  [&_td]:px-3 [&_td]:py-2 [&_td]:border [&_td]:border-(--color-border) [&_td]:align-top
  [&_a]:text-(--color-accent) [&_a]:underline [&_a]:underline-offset-2
  [&_img]:max-w-full [&_img]:h-auto [&_img]:rounded-lg [&_img]:my-4
`

function useFetched<T>(url: string, read: (r: Response) => Promise<T>) {
  const [state, setState] = useState<{ data: T | null; error: string | null }>({ data: null, error: null })
  useEffect(() => {
    let cancelled = false
    setState({ data: null, error: null })
    fetch(url)
      .then(async (r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`)
        return read(r)
      })
      .then((data) => !cancelled && setState({ data, error: null }))
      .catch((e: Error) => !cancelled && setState({ data: null, error: e.message }))
    return () => {
      cancelled = true
    }
  }, [url]) // eslint-disable-line react-hooks/exhaustive-deps
  return state
}

function Shell({
  title,
  badge,
  downloadUrl,
  openUrl,
  tools,
  error,
  loading,
  children,
}: {
  title: string
  badge: string
  downloadUrl: string
  openUrl?: string
  tools?: React.ReactNode
  error: string | null
  loading: boolean
  children: React.ReactNode
}) {
  return (
    <div className="flex flex-col h-full rounded-2xl border border-(--color-border) bg-(--color-surface) overflow-hidden">
      <ViewerToolbar title={title} badge={badge} downloadUrl={downloadUrl} openUrl={openUrl}>
        {tools}
      </ViewerToolbar>
      <div className="flex-1 overflow-auto">
        {error ? (
          <p className="text-center text-sm text-red-500 py-10">Could not load this file ({error}).</p>
        ) : loading ? (
          <div className="flex justify-center py-16">
            <div className="w-8 h-8 border-2 border-(--color-accent) border-t-transparent rounded-full animate-spin" />
          </div>
        ) : (
          children
        )}
      </div>
    </div>
  )
}

interface ViewerProps {
  url: string
  downloadUrl: string
  title: string
}

// ─── Markdown ─────────────────────────────────────────────────────────────────

export function MarkdownViewer({ url, downloadUrl, title }: ViewerProps) {
  const { data, error } = useFetched(url, (r) => r.text())
  return (
    <Shell title={title} badge="Markdown" downloadUrl={downloadUrl} openUrl={url} error={error} loading={data === null}>
      <article className={`max-w-3xl mx-auto px-4 sm:px-8 py-6 sm:py-8 ${PROSE}`}>
        <ReactMarkdown remarkPlugins={[remarkGfm]} rehypePlugins={[rehypeHighlight]}>
          {data ?? ''}
        </ReactMarkdown>
      </article>
    </Shell>
  )
}

// ─── Plain text ───────────────────────────────────────────────────────────────

export function TextViewer({ url, downloadUrl, title }: ViewerProps) {
  const { data, error } = useFetched(url, (r) => r.text())
  const [wrap, setWrap] = useState(true)
  const [large, setLarge] = useState(false)
  const lines = data?.split(/\r?\n/) ?? []

  const tools = (
    <>
      <button
        onClick={() => setWrap((w) => !w)}
        title={wrap ? 'Disable line wrap' : 'Wrap long lines'}
        className={`w-7 h-7 flex items-center justify-center rounded-lg hover:bg-(--color-bg) ${
          wrap ? 'text-(--color-accent)' : 'text-(--color-text-secondary)'
        }`}
      >
        <IconTextWrap size={15} />
      </button>
      <button
        onClick={() => setLarge((l) => !l)}
        title="Text size"
        className={`w-7 h-7 flex items-center justify-center rounded-lg hover:bg-(--color-bg) ${
          large ? 'text-(--color-accent)' : 'text-(--color-text-secondary)'
        }`}
      >
        <IconTextSize size={15} />
      </button>
    </>
  )

  return (
    <Shell
      title={title}
      badge="Text"
      downloadUrl={downloadUrl}
      openUrl={url}
      tools={tools}
      error={error}
      loading={data === null}
    >
      <div className={`font-mono ${large ? 'text-sm sm:text-base' : 'text-xs sm:text-[13px]'} leading-relaxed py-3`}>
        {lines.map((line, i) => (
          <div key={i} className="flex hover:bg-(--color-bg)/70">
            <span className="select-none shrink-0 w-10 sm:w-12 pr-3 text-right text-(--color-text-secondary)/60 tabular-nums">
              {i + 1}
            </span>
            <span
              className={`flex-1 pr-4 text-(--color-text-primary) ${
                wrap ? 'whitespace-pre-wrap break-words' : 'whitespace-pre'
              }`}
            >
              {line || ' '}
            </span>
          </div>
        ))}
      </div>
    </Shell>
  )
}

// ─── Word (.docx) ─────────────────────────────────────────────────────────────
// mammoth turns the document into clean semantic HTML, which reflows on phones
// (a page-faithful renderer would force fixed A4-width pages).

export function DocxViewer({ url, downloadUrl, title }: ViewerProps) {
  const { data, error } = useFetched(url, async (r) => {
    const [{ default: mammoth }, arrayBuffer] = await Promise.all([import('mammoth'), r.arrayBuffer()])
    const { value } = await mammoth.convertToHtml(
      { arrayBuffer },
      { styleMap: ["p[style-name='Title'] => h1:fresh", "p[style-name='Subtitle'] => h2:fresh"] },
    )
    return sanitize(value)
  })

  return (
    <Shell title={title} badge="Word" downloadUrl={downloadUrl} error={error} loading={data === null}>
      <article
        className={`max-w-3xl mx-auto px-4 sm:px-8 py-6 sm:py-8 ${PROSE}`}
        dangerouslySetInnerHTML={{ __html: data ?? '' }}
      />
    </Shell>
  )
}

/** mammoth emits a small tag set, but strip anything executable to be safe. */
function sanitize(html: string): string {
  const doc = new DOMParser().parseFromString(`<div>${html}</div>`, 'text/html')
  doc.querySelectorAll('script, style, iframe, object, embed, link, meta').forEach((el) => el.remove())
  doc.querySelectorAll('*').forEach((el) => {
    for (const attr of [...el.attributes]) {
      const name = attr.name.toLowerCase()
      const value = attr.value.trim().toLowerCase()
      if (name.startsWith('on')) el.removeAttribute(attr.name)
      else if ((name === 'href' || name === 'src') && /^(javascript|vbscript|data:text)/.test(value)) {
        el.removeAttribute(attr.name)
      }
    }
    if (el.tagName === 'A' && el.getAttribute('href')?.startsWith('http')) {
      el.setAttribute('target', '_blank')
      el.setAttribute('rel', 'noreferrer')
    }
  })
  return doc.body.firstElementChild?.innerHTML ?? ''
}
