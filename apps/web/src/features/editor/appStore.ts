import { create } from 'zustand'
import type { Id } from '@agentis/core'

interface AppState {
  shortcutsOpen: boolean
  dismissedInspectorFor: Id | null
  setShortcutsOpen: (open: boolean) => void
  dismissInspector: (nodeId: Id) => void
  restoreInspector: () => void
}

export const useAppStore = create<AppState>((set) => ({
  shortcutsOpen: false,
  dismissedInspectorFor: null,
  setShortcutsOpen: (open) => {
    set({ shortcutsOpen: open })
  },
  dismissInspector: (nodeId) => {
    set({ dismissedInspectorFor: nodeId })
  },
  restoreInspector: () => {
    set({ dismissedInspectorFor: null })
  },
}))
