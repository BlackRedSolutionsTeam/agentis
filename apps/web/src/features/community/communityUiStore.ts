import { create } from 'zustand'

interface CommunityUiState {
  shareId: string | null
  openShare: (workflowId: string) => void
  closeShare: () => void
}

export const useCommunityUi = create<CommunityUiState>((set) => ({
  shareId: null,
  openShare: (workflowId) => {
    set({ shareId: workflowId })
  },
  closeShare: () => {
    set({ shareId: null })
  },
}))
