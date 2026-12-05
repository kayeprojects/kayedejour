import { useEffect, useRef } from 'react'
import { Button } from './ui/button'

export interface ConfirmRequest {
  title: string
  message: string
  confirmLabel: string
  onConfirm: () => void | Promise<void>
}

interface ConfirmDialogProps {
  request: ConfirmRequest | null
  onClose: () => void
}

export function ConfirmDialog({ request, onClose }: ConfirmDialogProps) {
  const cancelRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!request) return
    cancelRef.current?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        onClose()
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [request, onClose])

  if (!request) return null

  const confirm = async () => {
    onClose()
    await request.onConfirm()
  }

  return (
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center bg-black/40 p-4"
      onClick={onClose}
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-title"
        aria-describedby="confirm-message"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm rounded-2xl border border-line bg-card p-6 shadow-xl animate-in fade-in zoom-in-95 duration-150"
      >
        <h2 id="confirm-title" className="font-serif text-xl font-medium text-ink">{request.title}</h2>
        <p id="confirm-message" className="mt-2 text-sm leading-relaxed text-ink-soft">{request.message}</p>
        <div className="mt-6 flex justify-end gap-2">
          <Button ref={cancelRef} variant="ghost" onClick={onClose}>Cancel</Button>
          <Button variant="destructive" onClick={confirm}>{request.confirmLabel}</Button>
        </div>
      </div>
    </div>
  )
}
