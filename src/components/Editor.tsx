import { useState, useEffect, useCallback } from 'react'
import { useEditor, EditorContent, BubbleMenu } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import Placeholder from '@tiptap/extension-placeholder'
import Image from '@tiptap/extension-image'
import { X, Save, Eye, Edit2, Trash2, Bold, Italic, List, ListOrdered, Quote, Heading2, ImageIcon, Type, Folder as FolderIcon, Loader2 } from 'lucide-react'
import { cn } from '../lib/utils'
import { Button } from './ui/button'
import { supabase } from '../lib/supabase'
import { toLocalDateKey, formatJournalDate } from '../lib/date'
import { validateImageFile, processAndUploadImage, describeUploadError } from '../lib/imageUpload'
import type { Note, NoteImage, Folder } from '../lib/types'
import type { ToastKind } from '../lib/useToasts'
import { ConfirmDialog, type ConfirmRequest } from './ConfirmDialog'
import SmartDateInput from './SmartDateInput'

interface EditorProps {
  note: Note | null
  isOpen: boolean
  onClose: () => void
  onSave: (note: Note) => void
  onDelete: (id: string) => void
  folders: Folder[]
  activeFolder?: string
  notify?: (message: string, kind?: ToastKind) => void
}

type TextSize = 'small' | 'medium' | 'large'

const WRITING_CLASS = 'prose dark:prose-invert max-w-[68ch] mx-auto focus:outline-none min-h-[300px] px-2 py-6 journal-prose'
const SIZE_CLASS: Record<TextSize, string> = {
  small: 'prose-sm',
  medium: 'prose-base',
  large: 'prose-lg',
}

const toolbarButton = (active: boolean) =>
  cn('h-8 px-2 text-ink-soft', active && 'bg-line text-ink')

export function Editor({ note, isOpen, onClose, onSave, onDelete, folders, activeFolder = 'Unsorted', notify }: EditorProps) {
  const [title, setTitle] = useState('')
  const [selectedFolder, setSelectedFolder] = useState('Unsorted')
  const [isFolderPickerOpen, setIsFolderPickerOpen] = useState(false)
  const [textSize, setTextSize] = useState<TextSize>('medium')
  const [isPreview, setIsPreview] = useState(false)
  const [isUploading, setIsUploading] = useState(false)
  const [attachedImages, setAttachedImages] = useState<NoteImage[]>([])
  const [date, setDate] = useState(toLocalDateKey())
  const [isDirty, setIsDirty] = useState(false)
  const [confirmRequest, setConfirmRequest] = useState<ConfirmRequest | null>(null)
  const [, setTick] = useState(0)

  const tell = useCallback(
    (message: string, kind: ToastKind = 'info') => {
      if (notify) notify(message, kind)
      else console[kind === 'error' ? 'error' : 'log'](message)
    },
    [notify],
  )

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        blockquote: {
          HTMLAttributes: { class: 'border-l-4 border-line pl-4 italic text-ink-soft' },
        },
      }),
      Placeholder.configure({ placeholder: 'Start writing your thoughts…' }),
      Image.configure({
        HTMLAttributes: { class: 'rounded-lg max-w-full my-4' },
      }),
    ],
    content: '',
    onUpdate: () => {
      setIsDirty(true)
      setTick((t) => t + 1)
    },
    editorProps: {
      attributes: { class: cn(WRITING_CLASS, SIZE_CLASS.medium) },
    },
  })

  useEffect(() => {
    if (note) {
      setTitle(note.title)
      editor?.commands.setContent(note.content, false)
      setAttachedImages(note.images || [])
      setSelectedFolder(note.folder || 'Unsorted')
      setDate(note.date ? toLocalDateKey(note.date) : toLocalDateKey())
    } else {
      setTitle('')
      editor?.commands.setContent('', false)
      setAttachedImages([])
      setSelectedFolder(activeFolder === 'All Notes' ? 'Unsorted' : activeFolder)
      setDate(toLocalDateKey())
    }
    setIsDirty(false)
  }, [note, editor, activeFolder])

  useEffect(() => {
    if (editor?.view?.dom) {
      editor.view.dom.className = cn(WRITING_CLASS, SIZE_CLASS[textSize])
    }
  }, [textSize, editor])

  const handleSave = useCallback(() => {
    if (!editor || isUploading) return
    const html = editor.getHTML()
    onSave({
      id: note?.id || '',
      title,
      content: html,
      date,
      folder: selectedFolder,
      // Drop images the user deleted from the text so they never linger as a card cover.
      images: attachedImages.filter((img) => html.includes(img.medium)),
    })
  }, [editor, isUploading, onSave, note, title, date, selectedFolder, attachedImages])

  const requestClose = useCallback(() => {
    if (!isDirty) {
      onClose()
      return
    }
    setConfirmRequest({
      title: 'Discard your changes?',
      message: 'This entry has changes that have not been saved.',
      confirmLabel: 'Discard changes',
      onConfirm: onClose,
    })
  }, [isDirty, onClose])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's' && !e.shiftKey) {
        e.preventDefault()
        handleSave()
      } else if (e.key === 'Escape' && !confirmRequest && !isFolderPickerOpen) {
        requestClose()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [handleSave, requestClose, confirmRequest, isFolderPickerOpen])

  const addImage = async () => {
    // Storage only accepts signed-in users, so check before doing any work.
    const { data: { session } } = await supabase.auth.getSession()
    if (!session?.user) {
      tell('Sign in with Google to add images. They are stored in your cloud account.', 'info')
      return
    }

    const input = document.createElement('input')
    input.type = 'file'
    input.accept = 'image/*'
    input.onchange = async () => {
      const file = input.files?.[0]
      if (!file) return

      const problem = validateImageFile(file)
      if (problem) {
        tell(problem, 'error')
        return
      }

      setIsUploading(true)
      try {
        const image = await processAndUploadImage(file, session.user.id)
        editor?.chain().focus().setImage({ src: image.medium }).run()
        setAttachedImages((prev) => [...prev, image])
        setIsDirty(true)
      } catch (error) {
        console.error('Error uploading image:', error)
        tell(describeUploadError(error), 'error')
      } finally {
        setIsUploading(false)
      }
    }
    input.click()
  }

  if (!isOpen) return null

  const text = editor?.getText() ?? ''
  const wordCount = text.trim() ? text.trim().split(/\s+/).length : 0
  const readingMinutes = Math.max(1, Math.round(wordCount / 200))

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-paper/70 backdrop-blur-sm p-0 sm:p-4 lg:p-8 animate-in fade-in duration-200">
      <div className="relative w-full h-full sm:max-w-4xl sm:h-[90vh] lg:h-[85vh] bg-card sm:border border-line sm:rounded-2xl shadow-2xl flex flex-col overflow-hidden animate-in zoom-in-95 duration-200">
        {/* Header */}
        <div className="border-b border-line bg-card shrink-0">
          <div className="h-14 sm:h-16 flex items-center justify-between px-4 sm:px-6 lg:px-8">
            <Button
              variant="ghost"
              size="icon"
              onClick={requestClose}
              className="text-ink-soft sm:hidden"
              aria-label="Close editor"
            >
              <X className="w-5 h-5" />
            </Button>

            <input
              id="entry-title"
              name="title"
              type="text"
              value={title}
              onChange={(e) => {
                setTitle(e.target.value)
                setIsDirty(true)
              }}
              placeholder="Untitled entry"
              aria-label="Entry title"
              className="bg-transparent text-xl sm:text-2xl font-serif font-medium text-ink placeholder:text-ink-soft/50 focus:outline-none flex-1 min-w-0 mr-2 sm:mr-4"
            />
            <div className="flex items-center gap-1 sm:gap-2">
              <Button onClick={handleSave} className="gap-1 sm:gap-2 px-3 sm:px-4" disabled={isUploading}>
                {isUploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                <span className="hidden sm:inline">{isUploading ? 'Uploading…' : 'Save'}</span>
              </Button>
              <Button
                variant="ghost"
                size="icon"
                onClick={requestClose}
                className="text-ink-soft hidden sm:flex"
                aria-label="Close editor"
              >
                <X className="w-5 h-5" />
              </Button>
            </div>
          </div>

          {/* Secondary controls: wraps instead of scrolling so the folder menu is never clipped */}
          <div className="min-h-12 flex flex-wrap items-center gap-1 px-2 sm:px-4 lg:px-8 py-1 border-t border-line">
            <SmartDateInput
              value={date}
              onChange={(value) => {
                setDate(value)
                setIsDirty(true)
              }}
              className="w-auto"
            />

            <div className="relative">
              <button
                onClick={() => setIsFolderPickerOpen(!isFolderPickerOpen)}
                className="flex items-center gap-2 px-3 py-1.5 text-sm text-ink-soft hover:text-ink rounded-md hover:bg-line/60 transition-colors"
                aria-haspopup="listbox"
                aria-expanded={isFolderPickerOpen}
              >
                <FolderIcon className="w-4 h-4" />
                <span className="max-w-[100px] truncate">{selectedFolder}</span>
              </button>

              {isFolderPickerOpen && (
                <>
                  <div className="fixed inset-0 z-40" onClick={() => setIsFolderPickerOpen(false)} />
                  <div className="absolute top-full left-0 mt-1 w-52 bg-card rounded-xl shadow-lg border border-line py-1 z-50 animate-in fade-in zoom-in-95 duration-100" role="listbox">
                    {['Unsorted', ...folders.map((f) => f.name)].map((name) => (
                      <button
                        key={name}
                        role="option"
                        aria-selected={selectedFolder === name}
                        onClick={() => {
                          setSelectedFolder(name)
                          setIsDirty(true)
                          setIsFolderPickerOpen(false)
                        }}
                        className={cn(
                          'w-full text-left px-4 py-2 text-sm hover:bg-line/50',
                          selectedFolder === name ? 'text-ink font-medium' : 'text-ink-soft',
                        )}
                      >
                        {name}
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>

            <div className="w-px h-5 bg-line mx-1 hidden sm:block" />

            <div className="hidden sm:flex items-center bg-sidebar rounded-lg p-1" role="group" aria-label="Text size">
              {(['small', 'medium', 'large'] as const).map((size, i) => (
                <button
                  key={size}
                  onClick={() => setTextSize(size)}
                  aria-pressed={textSize === size}
                  className={cn(
                    'p-1.5 rounded-md transition-colors',
                    textSize === size ? 'bg-card shadow-sm text-ink' : 'text-ink-soft hover:text-ink',
                  )}
                  title={`${size[0].toUpperCase()}${size.slice(1)} text`}
                >
                  <Type className={['w-3 h-3', 'w-4 h-4', 'w-5 h-5'][i]} />
                </button>
              ))}
            </div>

            <div className="w-px h-5 bg-line mx-1 hidden sm:block" />

            <Button
              variant="ghost"
              size="sm"
              onClick={() => setIsPreview(!isPreview)}
              className="gap-2 text-ink-soft px-3"
            >
              {isPreview ? <Edit2 className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              <span className="hidden sm:inline">{isPreview ? 'Edit' : 'Read'}</span>
            </Button>

            {note && (
              <Button
                variant="ghost"
                size="icon"
                onClick={() => onDelete(note.id)}
                className="text-ink-soft hover:text-red-500"
                aria-label="Delete entry"
              >
                <Trash2 className="w-4 h-4" />
              </Button>
            )}
          </div>
        </div>

        {/* Toolbar */}
        {!isPreview && editor && (
          <div className="border-b border-line px-3 sm:px-4 lg:px-8 py-2 flex items-center gap-1 bg-sidebar/60 shrink-0 overflow-x-auto">
            <Button variant="ghost" size="sm" aria-label="Bold" onClick={(e) => { e.preventDefault(); editor.chain().focus().toggleBold().run() }} className={toolbarButton(editor.isActive('bold'))}>
              <Bold className="w-4 h-4" />
            </Button>
            <Button variant="ghost" size="sm" aria-label="Italic" onClick={(e) => { e.preventDefault(); editor.chain().focus().toggleItalic().run() }} className={toolbarButton(editor.isActive('italic'))}>
              <Italic className="w-4 h-4" />
            </Button>
            <div className="w-px h-4 bg-line mx-2" />
            <Button variant="ghost" size="sm" aria-label="Heading" onClick={(e) => { e.preventDefault(); editor.chain().focus().toggleHeading({ level: 2 }).run() }} className={toolbarButton(editor.isActive('heading', { level: 2 }))}>
              <Heading2 className="w-4 h-4" />
            </Button>
            <Button variant="ghost" size="sm" aria-label="Bullet list" onClick={(e) => { e.preventDefault(); editor.chain().focus().toggleBulletList().run() }} className={toolbarButton(editor.isActive('bulletList'))}>
              <List className="w-4 h-4" />
            </Button>
            <Button variant="ghost" size="sm" aria-label="Numbered list" onClick={(e) => { e.preventDefault(); editor.chain().focus().toggleOrderedList().run() }} className={toolbarButton(editor.isActive('orderedList'))}>
              <ListOrdered className="w-4 h-4" />
            </Button>
            <Button variant="ghost" size="sm" aria-label="Quote" onClick={(e) => { e.preventDefault(); editor.chain().focus().toggleBlockquote().run() }} className={toolbarButton(editor.isActive('blockquote'))}>
              <Quote className="w-4 h-4" />
            </Button>
            <div className="w-px h-4 bg-line mx-2" />
            <Button
              variant="ghost"
              size="sm"
              onClick={(e) => { e.preventDefault(); addImage() }}
              disabled={isUploading}
              className="h-8 px-2 text-ink-soft"
              title="Insert image"
              aria-label="Insert image"
            >
              <ImageIcon className="w-4 h-4" />
            </Button>
          </div>
        )}

        {/* Content */}
        <div className="flex-1 overflow-hidden flex bg-card relative">
          {editor && !isPreview && (
            <BubbleMenu editor={editor} tippyOptions={{ duration: 100 }} className="flex items-center gap-1 p-1 rounded-lg border border-line bg-card shadow-lg">
              <button aria-label="Bold" onClick={() => editor.chain().focus().toggleBold().run()} className={cn('p-1.5 rounded hover:bg-line/60 text-ink-soft', editor.isActive('bold') && 'bg-line text-ink')}>
                <Bold className="w-4 h-4" />
              </button>
              <button aria-label="Italic" onClick={() => editor.chain().focus().toggleItalic().run()} className={cn('p-1.5 rounded hover:bg-line/60 text-ink-soft', editor.isActive('italic') && 'bg-line text-ink')}>
                <Italic className="w-4 h-4" />
              </button>
            </BubbleMenu>
          )}

          {isPreview ? (
            <article className="flex-1 overflow-y-auto px-4 sm:px-8 py-8">
              <div className="max-w-[68ch] mx-auto">
                <p className="text-sm text-ink-soft tabular-nums">
                  {formatJournalDate(date)} · {selectedFolder}
                </p>
                <h1 className="mt-2 font-serif text-4xl font-medium tracking-tight text-ink">{title || 'Untitled entry'}</h1>
                <div
                  className={cn('mt-6 prose dark:prose-invert max-w-none journal-prose', SIZE_CLASS[textSize])}
                  dangerouslySetInnerHTML={{ __html: editor?.getHTML() || '' }}
                />
              </div>
            </article>
          ) : (
            <div className="flex-1 overflow-y-auto cursor-text px-4 sm:px-6 lg:px-8" onClick={() => editor?.commands.focus()}>
              <EditorContent editor={editor} />
            </div>
          )}

          {isUploading && (
            <div className="absolute inset-0 z-10 flex items-center justify-center bg-card/70 backdrop-blur-[2px]" role="status">
              <div className="flex items-center gap-3 rounded-full border border-line bg-card px-5 py-3 text-sm text-ink shadow-lg">
                <Loader2 className="w-4 h-4 animate-spin" />
                Uploading image…
              </div>
            </div>
          )}
        </div>

        <div className="shrink-0 border-t border-line px-4 sm:px-8 py-2 text-xs text-ink-soft flex items-center justify-between tabular-nums">
          <span>{wordCount} {wordCount === 1 ? 'word' : 'words'} · {readingMinutes} min read</span>
          <span>{isDirty ? 'Unsaved changes' : 'All changes saved'}</span>
        </div>
      </div>

      <ConfirmDialog request={confirmRequest} onClose={() => setConfirmRequest(null)} />
    </div>
  )
}
