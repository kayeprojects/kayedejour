/** One uploaded image in three sizes. */
export interface NoteImage {
  thumb: string
  medium: string
  large: string
}

/** A journal entry as the UI sees it (`date` is the user-chosen entry date). */
export interface Note {
  id: string
  title: string
  content: string
  date: string
  folder?: string
  user_id?: string
  images?: NoteImage[]
}

/** A collection of notes. */
export interface Folder {
  id: string
  name: string
}
