import { create } from 'zustand'
import type { Id } from '@agentis/core'
import {
  readLibraryCollapsed,
  writeLibraryCollapsed,
} from '@/shared/platform/storage/libraryMemory'
import type { FxLevel, ZoomBand } from './fxLevel'

const FRESH_MS = 1200
export const LEAVE_MS = 200
const HOVER_DEBOUNCE_MS = 40
const LIBRARY_AUTO_COLLAPSE_WIDTH = 1100

export interface DropMenuState {
  originId: Id
  origin: 'agent-out' | 'agent-in'
  client: { x: number; y: number }
  flow: { x: number; y: number }
  from: { x: number; y: number }
  color: string
}

interface CanvasUiState {
  dropMenu: DropMenuState | null
  openDropMenu: (menu: DropMenuState) => void
  closeDropMenu: () => void
  hoveredNodeId: Id | null
  freshNodeIds: ReadonlySet<Id>
  freshLinkIds: ReadonlySet<Id>
  leavingNodeIds: ReadonlySet<Id>
  leavingLinkIds: ReadonlySet<Id>
  pings: Readonly<Record<Id, number>>
  fxLevel: FxLevel
  zoomBand: ZoomBand
  visibleEdgeCount: number
  locked: boolean
  hoveredSkillId: Id | null
  draggingSkillId: Id | null
  skillDropTargetId: Id | null
  libraryCollapsed: boolean
  setHoveredSkill: (id: Id | null) => void
  startSkillDrag: (id: Id) => void
  setSkillDropTarget: (id: Id | null) => void
  endSkillDrag: () => void
  setLibraryCollapsed: (collapsed: boolean) => void
  setHovered: (id: Id | null) => void
  markFresh: (nodeIds: readonly Id[], linkIds: readonly Id[]) => void
  markLeaving: (nodeIds: readonly Id[], linkIds: readonly Id[]) => void
  clearLeaving: () => void
  pingNode: (id: Id) => void
  setFxLevel: (level: FxLevel) => void
  setZoomBand: (band: ZoomBand) => void
  edgeMounted: () => void
  edgeUnmounted: () => void
  toggleLocked: () => void
}

function without(source: ReadonlySet<Id>, ids: readonly Id[]): ReadonlySet<Id> {
  const next = new Set(source)
  ids.forEach((id) => next.delete(id))
  return next
}

function withAll(source: ReadonlySet<Id>, ids: readonly Id[]): ReadonlySet<Id> {
  return new Set([...source, ...ids])
}

function initialLibraryCollapsed(): boolean {
  const saved = readLibraryCollapsed()
  if (saved !== null) return saved
  return typeof window !== 'undefined' && window.innerWidth < LIBRARY_AUTO_COLLAPSE_WIDTH
}

let hoverTimer: ReturnType<typeof setTimeout> | null = null

export const useCanvasUi = create<CanvasUiState>((set) => ({
  dropMenu: null,
  openDropMenu: (menu) => {
    set({ dropMenu: menu })
  },
  closeDropMenu: () => {
    set({ dropMenu: null })
  },
  hoveredNodeId: null,
  freshNodeIds: new Set(),
  freshLinkIds: new Set(),
  leavingNodeIds: new Set(),
  leavingLinkIds: new Set(),
  pings: {},
  fxLevel: 'high',
  zoomBand: 'near',
  visibleEdgeCount: 0,
  locked: false,
  hoveredSkillId: null,
  draggingSkillId: null,
  skillDropTargetId: null,
  libraryCollapsed: initialLibraryCollapsed(),
  setHoveredSkill: (id) => {
    set({ hoveredSkillId: id })
  },
  startSkillDrag: (id) => {
    set({ draggingSkillId: id, skillDropTargetId: null })
  },
  setSkillDropTarget: (id) => {
    set((state) => (state.skillDropTargetId === id ? state : { skillDropTargetId: id }))
  },
  endSkillDrag: () => {
    set({ draggingSkillId: null, skillDropTargetId: null })
  },
  setLibraryCollapsed: (collapsed) => {
    writeLibraryCollapsed(collapsed)
    set({ libraryCollapsed: collapsed })
  },
  setHovered: (id) => {
    if (hoverTimer !== null) clearTimeout(hoverTimer)
    hoverTimer = setTimeout(() => {
      hoverTimer = null
      set({ hoveredNodeId: id })
    }, HOVER_DEBOUNCE_MS)
  },
  markFresh: (nodeIds, linkIds) => {
    set((state) => ({
      freshNodeIds: withAll(state.freshNodeIds, nodeIds),
      freshLinkIds: withAll(state.freshLinkIds, linkIds),
    }))
    setTimeout(() => {
      set((state) => ({
        freshNodeIds: without(state.freshNodeIds, nodeIds),
        freshLinkIds: without(state.freshLinkIds, linkIds),
      }))
    }, FRESH_MS)
  },
  markLeaving: (nodeIds, linkIds) => {
    set((state) => ({
      leavingNodeIds: withAll(state.leavingNodeIds, nodeIds),
      leavingLinkIds: withAll(state.leavingLinkIds, linkIds),
    }))
  },
  clearLeaving: () => {
    set({ leavingNodeIds: new Set(), leavingLinkIds: new Set() })
  },
  pingNode: (id) => {
    set((state) => ({ pings: { ...state.pings, [id]: (state.pings[id] ?? 0) + 1 } }))
  },
  setFxLevel: (level) => {
    set({ fxLevel: level })
  },
  setZoomBand: (band) => {
    set({ zoomBand: band })
  },
  edgeMounted: () => {
    set((state) => ({ visibleEdgeCount: state.visibleEdgeCount + 1 }))
  },
  edgeUnmounted: () => {
    set((state) => ({ visibleEdgeCount: Math.max(0, state.visibleEdgeCount - 1) }))
  },
  toggleLocked: () => {
    set((state) => ({ locked: !state.locked }))
  },
}))
