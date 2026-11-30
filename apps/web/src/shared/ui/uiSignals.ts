import { create } from 'zustand'
import type { Id } from '@agentis/core'

export type InspectorTab = 'general' | 'instructions' | 'skills' | 'advanced' | 'files' | 'agents'

interface Request {
  nodeId: Id | null
  seq: number
}

interface UiSignalsState {
  nameFocus: Request
  linkPicker: Request
  requestNameFocus: (nodeId: Id) => void
  clearNameFocus: () => void
  requestLinkPicker: (nodeId: Id) => void
  clearLinkPicker: () => void
}

export const useUiSignals = create<UiSignalsState>((set, get) => ({
  nameFocus: { nodeId: null, seq: 0 },
  linkPicker: { nodeId: null, seq: 0 },
  requestNameFocus: (nodeId) => {
    set({ nameFocus: { nodeId, seq: get().nameFocus.seq + 1 } })
  },
  clearNameFocus: () => {
    if (get().nameFocus.nodeId !== null)
      set({ nameFocus: { nodeId: null, seq: get().nameFocus.seq } })
  },
  requestLinkPicker: (nodeId) => {
    set({ linkPicker: { nodeId, seq: get().linkPicker.seq + 1 } })
  },
  clearLinkPicker: () => {
    if (get().linkPicker.nodeId !== null) {
      set({ linkPicker: { nodeId: null, seq: get().linkPicker.seq } })
    }
  },
}))
