import { create } from 'zustand'
import {
  readCollapsedSections,
  readProjectSidebarCollapsed,
  writeCollapsedSections,
  writeProjectSidebarCollapsed,
} from '@/shared/platform/storage/projectsMemory'

export type DragPayload = { kind: 'workflows'; ids: string[] } | { kind: 'project'; id: string }

export type RenamePlace = 'sidebar' | 'section' | 'title'

interface NewProjectRequest {
  moveIds: string[] | null
  name: string
}

interface ProjectUiState {
  newProject: NewProjectRequest | null
  moveIds: string[] | null
  renaming: { id: string; place: RenamePlace } | null
  drag: DragPayload | null
  sidebarCollapsed: boolean
  collapsedSections: ReadonlySet<string>
  deletedIds: ReadonlySet<string>
  openNewProject: (request?: Partial<NewProjectRequest>) => void
  closeNewProject: () => void
  openMove: (ids: readonly string[]) => void
  closeMove: () => void
  startRename: (id: string, place: RenamePlace) => void
  stopRename: () => void
  setDrag: (drag: DragPayload | null) => void
  setSidebarCollapsed: (collapsed: boolean) => void
  toggleSection: (key: string) => void
  markDeleted: (id: string) => void
}

export const useProjectUi = create<ProjectUiState>((set, get) => ({
  newProject: null,
  moveIds: null,
  renaming: null,
  drag: null,
  sidebarCollapsed: readProjectSidebarCollapsed(),
  collapsedSections: new Set(readCollapsedSections()),
  deletedIds: new Set(),
  openNewProject: (request = {}) => {
    set({ newProject: { moveIds: request.moveIds ?? null, name: request.name ?? '' } })
  },
  closeNewProject: () => {
    set({ newProject: null })
  },
  openMove: (ids) => {
    if (ids.length > 0) set({ moveIds: [...ids] })
  },
  closeMove: () => {
    set({ moveIds: null })
  },
  startRename: (id, place) => {
    set({ renaming: { id, place } })
  },
  stopRename: () => {
    set({ renaming: null })
  },
  setDrag: (drag) => {
    set({ drag })
  },
  setSidebarCollapsed: (collapsed) => {
    writeProjectSidebarCollapsed(collapsed)
    set({ sidebarCollapsed: collapsed })
  },
  toggleSection: (key) => {
    const next = new Set(get().collapsedSections)
    if (next.has(key)) next.delete(key)
    else next.add(key)
    writeCollapsedSections([...next])
    set({ collapsedSections: next })
  },
  markDeleted: (id) => {
    set((state) => ({ deletedIds: new Set(state.deletedIds).add(id) }))
  },
}))

export const WORKFLOW_DRAG_TYPE = 'application/x-agentis-workflows'
export const PROJECT_DRAG_TYPE = 'application/x-agentis-project'

export function startWorkflowDrag(event: React.DragEvent, ids: readonly string[]): void {
  event.dataTransfer.effectAllowed = 'move'
  event.dataTransfer.setData(WORKFLOW_DRAG_TYPE, JSON.stringify(ids))
  useProjectUi.getState().setDrag({ kind: 'workflows', ids: [...ids] })
}

export function startProjectDrag(event: React.DragEvent, id: string): void {
  event.dataTransfer.effectAllowed = 'move'
  event.dataTransfer.setData(PROJECT_DRAG_TYPE, id)
  useProjectUi.getState().setDrag({ kind: 'project', id })
}

export function endDrag(): void {
  useProjectUi.getState().setDrag(null)
}
