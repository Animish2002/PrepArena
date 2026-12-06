import {
  IconPlayerPlayFilled,
  IconBrandYoutubeFilled,
  IconFileTypePdf,
  IconMarkdown,
  IconFileText,
  IconFileWord,
} from '@tabler/icons-react'
import { typeKey, type LibraryItem } from '../../lib/library'

export function TypeIcon({ item, size = 28 }: { item: LibraryItem; size?: number }) {
  const key = typeKey(item)
  if (key === 'youtube') return <IconBrandYoutubeFilled size={size} />
  if (key === 'pdf') return <IconFileTypePdf size={size} stroke={1.5} />
  if (key === 'md' || key === 'markdown') return <IconMarkdown size={size} stroke={1.5} />
  if (key === 'docx') return <IconFileWord size={size} stroke={1.5} />
  if (key === 'txt') return <IconFileText size={size} stroke={1.5} />
  return <IconPlayerPlayFilled size={size} />
}
