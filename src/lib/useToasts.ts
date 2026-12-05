import { useCallback, useState } from 'react'

export type ToastKind = 'success' | 'error' | 'info'

export interface Toast {
  id: number
  message: string
  kind: ToastKind
}

let nextId = 1

/** Small toast queue: `notify` is stable, so it is safe in effect dependencies. */
export function useToasts() {
  const [toasts, setToasts] = useState<Toast[]>([])

  const dismiss = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id))
  }, [])

  const notify = useCallback((message: string, kind: ToastKind = 'info') => {
    const id = nextId++
    setToasts((prev) => [...prev.slice(-2), { id, message, kind }])
    window.setTimeout(() => dismiss(id), kind === 'error' ? 7000 : 3500)
  }, [dismiss])

  return { toasts, notify, dismiss }
}
