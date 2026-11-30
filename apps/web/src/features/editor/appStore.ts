import { create } from 'zustand'
import type { Id } from '@agentis/core'
import type { ExportMode } from '@/features/export'

interface AppState {
  exportDialogOpen: boolean
  exportMode: ExportMode
  shortcutsOpen: boolean
  dismissedInspectorFor: Id | null
  openExportDialog: (mode?: ExportMode) => void
  closeExportDialog: () => void
  setShortcutsOpen: (open: boolean) => void
  dismissInspector: (nodeId: Id) => void
  restoreInspector: () => void
}

export const useAppStore = create<AppState>((set) => ({
  exportDialogOpen: false,
  exportMode: 'zip',
  shortcutsOpen: false,
  dismissedInspectorFor: null,
  openExportDialog: (mode = 'zip') => {
    set({ exportDialogOpen: true, exportMode: mode })
  },
  closeExportDialog: () => {
    set({ exportDialogOpen: false })
  },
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
