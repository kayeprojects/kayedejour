import { supabase } from './supabase'
import type { NoteImage } from './types'

export const MAX_IMAGE_BYTES = 10 * 1024 * 1024
export const IMAGE_VARIANTS = [
  { key: 'thumb', width: 300, quality: 0.7 },
  { key: 'medium', width: 800, quality: 0.8 },
  { key: 'large', width: 1600, quality: 0.8 },
] as const

const CANVAS_SAFE_TYPES = ['image/jpeg', 'image/png', 'image/webp']

/** Returns a user-facing problem with the file, or null when it is fine to upload. */
export function validateImageFile(file: File): string | null {
  if (!file.type.startsWith('image/')) return 'That file is not an image.'
  if (file.size > MAX_IMAGE_BYTES) return 'Images must be 10 MB or smaller.'
  return null
}

/** Turns a Supabase storage error into something the user can act on. */
export function describeUploadError(error: unknown): string {
  const message = error instanceof Error ? error.message : typeof error === 'string' ? error : JSON.stringify(error)
  const lower = (message || '').toLowerCase()
  if (lower.includes('row-level security') || lower.includes('violates')) {
    return "The server refused this upload (storage permissions). Ask the app owner to apply the latest database migration."
  }
  if (lower.includes('bucket not found')) return 'The image bucket does not exist yet. Ask the app owner to apply the latest database migration.'
  if (lower.includes('too large') || lower.includes('exceeded') || lower.includes('413')) return 'That image is too large for the server.'
  if (lower.includes('failed to fetch') || lower.includes('network')) return 'Could not reach the server. Check your connection and try again.'
  if (lower.includes('mime') || lower.includes('not supported')) return 'This image format is not supported. Use JPEG, PNG or WebP.'
  return `Upload failed: ${message}`
}

/** Scales an image down to `targetWidth` (never up). Always releases the object URL. */
export function resizeImage(file: File, targetWidth: number, quality = 0.8): Promise<File> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file)
    const img = document.createElement('img')

    img.onload = () => {
      URL.revokeObjectURL(objectUrl)
      try {
        const canvas = document.createElement('canvas')
        const ctx = canvas.getContext('2d')
        if (!ctx) throw new Error('Could not get canvas context')

        const scale = img.width > targetWidth ? targetWidth / img.width : 1
        canvas.width = Math.max(1, Math.round(img.width * scale))
        canvas.height = Math.max(1, Math.round(img.height * scale))
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height)

        // Types the canvas cannot encode (GIF, HEIC, ...) become JPEG.
        const outputType = CANVAS_SAFE_TYPES.includes(file.type) ? file.type : 'image/jpeg'
        canvas.toBlob(
          (blob) => {
            if (!blob) {
              reject(new Error('Could not process this image.'))
              return
            }
            const base = file.name.replace(/\.[^.]+$/, '') || 'image'
            const ext = outputType === 'image/jpeg' ? 'jpg' : outputType.split('/')[1]
            resolve(new File([blob], `${base}_${targetWidth}w.${ext}`, { type: outputType, lastModified: Date.now() }))
          },
          outputType,
          quality,
        )
      } catch (err) {
        reject(err instanceof Error ? err : new Error(String(err)))
      }
    }

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl)
      reject(new Error('This image could not be read. Try a JPEG, PNG or WebP file.'))
    }

    img.src = objectUrl
  })
}

function randomId(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`
}

/** Uploads into `<userId>/…`, the only folder the storage policies let this user write to. */
export async function uploadJournalImage(file: File, userId: string, variant: string): Promise<string> {
  const ext = file.name.split('.').pop() || 'jpg'
  const path = `${userId}/${randomId()}_${variant}.${ext}`

  const { error } = await supabase.storage
    .from('uploads')
    .upload(path, file, { contentType: file.type, cacheControl: '3600', upsert: false })
  if (error) throw error

  return supabase.storage.from('uploads').getPublicUrl(path).data.publicUrl
}

/** Resizes to thumb/medium/large and uploads all three. */
export async function processAndUploadImage(file: File, userId: string): Promise<NoteImage> {
  const resized = await Promise.all(IMAGE_VARIANTS.map((v) => resizeImage(file, v.width, v.quality)))
  const [thumb, medium, large] = await Promise.all(
    resized.map((f, i) => uploadJournalImage(f, userId, IMAGE_VARIANTS[i].key)),
  )
  return { thumb, medium, large }
}
