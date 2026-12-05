import { X } from 'lucide-react'
import { cn } from '../lib/utils'
import type { Toast } from '../lib/useToasts'

interface ToastViewportProps {
  toasts: Toast[]
  onDismiss: (id: number) => void
}

const KIND_STYLES = {
  success: 'border-accent',
  error: 'border-red-500',
  info: 'border-line',
} as const

export function ToastViewport({ toasts, onDismiss }: ToastViewportProps) {
  return (
    <div
      aria-live="polite"
      className="fixed bottom-4 left-1/2 -translate-x-1/2 z-[100] flex w-[min(92vw,26rem)] flex-col gap-2 pointer-events-none"
    >
      {toasts.map((toast) => (
        <div
          key={toast.id}
          role={toast.kind === 'error' ? 'alert' : 'status'}
          className={cn(
            'pointer-events-auto flex items-start gap-3 rounded-xl border-l-4 border bg-card px-4 py-3 text-sm text-ink shadow-lg animate-in fade-in slide-in-from-bottom-2 duration-200',
            KIND_STYLES[toast.kind],
          )}
        >
          <p className="flex-1 leading-snug">{toast.message}</p>
          <button
            onClick={() => onDismiss(toast.id)}
            className="shrink-0 rounded p-0.5 text-ink-soft hover:text-ink"
            aria-label="Dismiss"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      ))}
    </div>
  )
}
