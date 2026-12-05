import { useState } from 'react'
import { Folder as FolderIcon } from 'lucide-react'
import { formatJournalDate } from '../lib/date'
import { cn } from '../lib/utils'
import type { Note } from '../lib/types'

interface NoteCardProps {
  note: Note
  onClick: () => void
  /** Show the collection name (used in "All Notes"). */
  showFolderBadge?: boolean
}

// Extracts readable text from TipTap HTML, keeping paragraph breaks.
function getPreviewText(htmlContent: string): string {
  return htmlContent
    .replace(/<\/(p|div|h[1-6]|li|blockquote)>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<li[^>]*>/gi, '• ')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/ {2,}/g, ' ')
    .trim()
}

export function NoteCard({ note, onClick, showFolderBadge = false }: NoteCardProps) {
  const [coverFailed, setCoverFailed] = useState(false)
  const coverImage = !coverFailed && note.images && note.images.length > 0 ? note.images[0].thumb : null
  const previewText = getPreviewText(note.content)
  const wordCount = previewText ? previewText.split(/\s+/).length : 0

  return (
    <button
      type="button"
      onClick={onClick}
      className="w-full h-full text-left bg-card border border-line rounded-xl flex flex-col overflow-hidden transition-[border-color,box-shadow] duration-200 [@media(hover:hover)]:hover:border-ink-soft/50 [@media(hover:hover)]:hover:shadow-md focus-visible:outline-2 focus-visible:outline-accent group"
    >
      {coverImage && (
        <div className="h-[124px] w-full shrink-0 overflow-hidden bg-sidebar">
          <img
            src={coverImage}
            alt="Entry cover"
            loading="lazy"
            decoding="async"
            onError={() => setCoverFailed(true)}
            className="w-full h-full object-cover"
          />
        </div>
      )}
      <div className={cn('flex flex-col flex-1 min-h-0 w-full', coverImage ? 'p-4' : 'p-5')}>
        <div className={cn('flex items-center justify-between gap-2 text-xs text-ink-soft tabular-nums shrink-0', coverImage ? 'mb-1.5' : 'mb-2.5')}>
          <span>{formatJournalDate(note.date)}</span>
          {showFolderBadge && note.folder && (
            <span className="flex items-center gap-1 min-w-0 rounded-full border border-line px-2 py-0.5">
              <FolderIcon className="w-3 h-3 shrink-0" aria-hidden="true" />
              <span className="truncate max-w-[110px]">{note.folder}</span>
            </span>
          )}
        </div>
        <h3 className={cn('font-serif font-medium text-ink shrink-0', coverImage ? 'text-[1.05rem] leading-snug mb-1 line-clamp-1' : 'text-lg leading-snug mb-2 line-clamp-2')}>
          {note.title || 'Untitled'}
        </h3>
        <p className={cn('font-serif text-ink-soft leading-relaxed whitespace-pre-line', coverImage ? 'text-sm line-clamp-2' : 'text-[0.95rem] line-clamp-5 flex-1')}>
          {previewText}
        </p>
        {!coverImage && (
          <div className="mt-auto pt-2.5 border-t border-line/60 text-[11px] text-ink-soft tabular-nums shrink-0">
            {wordCount === 0 ? 'Empty entry' : `${wordCount} ${wordCount === 1 ? 'word' : 'words'}`}
          </div>
        )}
      </div>
    </button>
  )
}
