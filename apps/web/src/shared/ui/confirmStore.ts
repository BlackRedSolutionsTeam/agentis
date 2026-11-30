import { create } from 'zustand'

export type ConfirmResult = 'confirm' | 'extra' | 'cancel'

export interface ConfirmOptions {
  title: string
  message: string
  details?: string
  confirmLabel: string
  extraLabel?: string
  cancelLabel?: string
  hideCancel?: boolean
  tone?: 'danger' | 'neutral'
}

interface ConfirmRequest extends ConfirmOptions {
  resolve: (result: ConfirmResult) => void
}

interface ConfirmState {
  request: ConfirmRequest | null
  settle: (result: ConfirmResult) => void
}

export const useConfirmStore = create<ConfirmState>((set, get) => ({
  request: null,
  settle: (result) => {
    const { request } = get()
    if (request === null) return
    set({ request: null })
    request.resolve(result)
  },
}))

export function confirm(options: ConfirmOptions): Promise<ConfirmResult> {
  return new Promise((resolve) => {
    useConfirmStore.getState().settle('cancel')
    useConfirmStore.setState({ request: { ...options, resolve } })
  })
}
