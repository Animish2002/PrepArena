import { IconDownload, IconExternalLink } from '@tabler/icons-react'

interface ViewerToolbarProps {
  title: string
  badge: string
  downloadUrl?: string
  openUrl?: string
  children?: React.ReactNode
}

/** Sticky header shared by the document viewers. */
export default function ViewerToolbar({ title, badge, downloadUrl, openUrl, children }: ViewerToolbarProps) {
  return (
    <div className="flex items-center gap-2 px-3 py-2 border-b border-(--color-border) bg-(--color-surface) shrink-0">
      <span className="hidden sm:inline-flex px-2 py-0.5 rounded-md bg-(--color-bg) text-[10px] font-bold uppercase tracking-wider text-(--color-text-secondary)">
        {badge}
      </span>
      <p className="flex-1 min-w-0 truncate text-sm font-medium text-(--color-text-primary)">{title}</p>
      <div className="flex items-center gap-1.5 shrink-0">
        {children}
        {openUrl && (
          <a
            href={openUrl}
            target="_blank"
            rel="noreferrer"
            title="Open in new tab"
            className="hidden sm:flex w-7 h-7 items-center justify-center rounded-lg text-(--color-text-secondary) hover:text-(--color-text-primary) hover:bg-(--color-bg)"
          >
            <IconExternalLink size={15} />
          </a>
        )}
        {downloadUrl && (
          <a
            href={downloadUrl}
            title="Download"
            className="w-7 h-7 flex items-center justify-center rounded-lg text-(--color-text-secondary) hover:text-(--color-text-primary) hover:bg-(--color-bg)"
          >
            <IconDownload size={15} />
          </a>
        )}
      </div>
    </div>
  )
}
