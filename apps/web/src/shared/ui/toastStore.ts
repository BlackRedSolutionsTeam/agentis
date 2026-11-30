import { create } from 'zustand'
import { UNDO_WINDOW_MS } from '@/shared/motion'

export type ToastKind = 'info' | 'success' | 'error'

export interface ToastAction {
  label: string
  run: () => void
}

export interface ToastItem {
  id: number
  kind: ToastKind
  message: string
  action: ToastAction | null
  durationMs: number | null
}

interface ToastState {
  toasts: ToastItem[]
  announcement: string
  dismiss: (id: number) => void
}

export const useToastStore = create<ToastState>((set) => ({
  toasts: [],
  announcement: '',
  dismiss: (id) => {
    set((state) => ({ toasts: state.toasts.filter((item) => item.id !== id) }))
  },
}))

export interface ToastOptions {
  kind?: ToastKind
  action?: ToastAction
  durationMs?: number
}

let nextToastId = 1

export function toast(message: string, options: ToastOptions = {}): number {
  const id = nextToastId
  nextToastId += 1
  const kind = options.kind ?? 'info'
  const action = options.action ?? null
  const durationMs =
    kind === 'error' ? null : (options.durationMs ?? (action === null ? 4000 : UNDO_WINDOW_MS))
  const item: ToastItem = { id, kind, message, action, durationMs }
  useToastStore.setState((state) => ({
    toasts: [...state.toasts.slice(-2), item],
    announcement: message,
  }))
  return id
}

export function announce(message: string): void {
  useToastStore.setState({ announcement: message })
}
