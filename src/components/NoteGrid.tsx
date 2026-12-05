import { Plus, SearchX } from 'lucide-react'
import { NoteCard } from './NoteCard'
import type { Note } from '../lib/types'

interface NoteGridProps {
  notes: Note[]
  onNoteClick: (note: Note) => void
  onNewNote: () => void
  searchQuery?: string
  onClearSearch?: () => void
  showFolderBadge?: boolean
}

export function NoteGrid({ notes, onNoteClick, onNewNote, searchQuery = '', onClearSearch, showFolderBadge = false }: NoteGridProps) {
  const isSearching = searchQuery.trim() !== ''

  if (notes.length === 0 && isSearching) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 py-24 text-center" role="status">
        <SearchX className="w-8 h-8 text-ink-soft" aria-hidden="true" />
        <p className="font-serif text-xl text-ink">No entries match “{searchQuery.trim()}”</p>
        {onClearSearch && (
          <button onClick={onClearSearch} className="text-sm text-accent underline underline-offset-4">
            Clear search
          </button>
        )}
      </div>
    )
  }

  return (
    <>
      <div
        data-testid="note-grid"
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3 sm:gap-4 lg:gap-6 pb-20"
      >
        <div className="h-[272px]">
          <button
            onClick={onNewNote}
            className="w-full h-full rounded-xl border-2 border-dashed border-line [@media(hover:hover)]:hover:border-accent [@media(hover:hover)]:hover:bg-card flex flex-col items-center justify-center gap-2.5 px-4 text-center transition-colors duration-200 text-ink-soft [@media(hover:hover)]:hover:text-accent focus-visible:outline-2 focus-visible:outline-accent"
          >
            <span className="w-10 h-10 rounded-full bg-sidebar flex items-center justify-center">
              <Plus className="w-5 h-5" aria-hidden="true" />
            </span>
            <span className="text-sm font-medium text-ink">New entry</span>
            <span className="text-xs text-ink-soft">Write today's page</span>
          </button>
        </div>

        {notes.map((note) => (
          <div
            key={note.id}
            className="h-[272px] [content-visibility:auto] [contain-intrinsic-size:auto_272px]"
          >
            <NoteCard
              note={note}
              onClick={() => onNoteClick(note)}
              showFolderBadge={showFolderBadge}
            />
          </div>
        ))}
      </div>
      {notes.length === 0 && (
        <p className="mt-4 text-center font-serif text-ink-soft">
          Nothing here yet. Start with today.
        </p>
      )}
    </>
  )
}
