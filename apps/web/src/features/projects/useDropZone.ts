import { useQuery } from '@tanstack/react-query'
import { useState, type DragEvent } from 'react'
import { workflowListQuery } from '@/shared/api/workflowList'
import { effectiveProjectId, reorderProjects } from './projectParams'
import { PROJECT_DRAG_TYPE, WORKFLOW_DRAG_TYPE, endDrag, useProjectUi } from './projectUiStore'
import { useProjectActions, useProjectList } from './useProjects'

export type DropState = 'move' | 'before' | 'after' | null

interface DropZoneOptions {
  moveTo?: string | null
  reorder?: string
  disabled?: boolean
}

export interface DropZone {
  state: DropState
  candidate: 'move' | 'reorder' | null
  handlers: {
    onDragEnter: (event: DragEvent<HTMLElement>) => void
    onDragOver: (event: DragEvent<HTMLElement>) => void
    onDragLeave: (event: DragEvent<HTMLElement>) => void
    onDrop: (event: DragEvent<HTMLElement>) => void
  }
}

function carries(event: DragEvent<HTMLElement>, type: string): boolean {
  return event.dataTransfer.types.includes(type)
}

export function useDropZone({ moveTo, reorder, disabled = false }: DropZoneOptions): DropZone {
  const drag = useProjectUi((state) => state.drag)
  const projects = useProjectList()
  const workflows = useQuery({ ...workflowListQuery, enabled: false })
  const actions = useProjectActions()
  const [state, setState] = useState<DropState>(null)

  const canMove = !disabled && moveTo !== undefined && drag?.kind === 'workflows'
  const canReorder =
    !disabled && reorder !== undefined && drag?.kind === 'project' && drag.id !== reorder
  const candidate = canMove ? 'move' : canReorder ? 'reorder' : null

  function accepts(event: DragEvent<HTMLElement>): boolean {
    if (canMove) return carries(event, WORKFLOW_DRAG_TYPE)
    if (canReorder) return carries(event, PROJECT_DRAG_TYPE)
    return false
  }

  function sideOf(event: DragEvent<HTMLElement>): 'before' | 'after' {
    const rect = event.currentTarget.getBoundingClientRect()
    return event.clientY < rect.top + rect.height / 2 ? 'before' : 'after'
  }

  function track(event: DragEvent<HTMLElement>): void {
    if (!accepts(event)) return
    event.preventDefault()
    event.dataTransfer.dropEffect = 'move'
    const next = canMove ? 'move' : sideOf(event)
    if (next !== state) setState(next)
  }

  function movableIds(ids: readonly string[], target: string | null): string[] {
    const items = workflows.data
    if (items === undefined) return [...ids]
    const known = projects.data === undefined ? null : new Set(projects.data.items.map((p) => p.id))
    return ids.filter((id) => {
      const item = items.find((entry) => entry.id === id)
      return item === undefined || effectiveProjectId(item, known) !== target
    })
  }

  function drop(event: DragEvent<HTMLElement>): void {
    const side = state
    setState(null)
    if (!accepts(event) || drag === null) return
    event.preventDefault()
    endDrag()
    if (drag.kind === 'workflows' && moveTo !== undefined) {
      const ids = movableIds(drag.ids, moveTo)
      if (ids.length > 0) actions.move.mutate({ ids, projectId: moveTo })
      return
    }
    if (drag.kind !== 'project' || reorder === undefined || projects.data === undefined) return
    const sorted = projects.data.items
    const index = sorted.findIndex((project) => project.id === reorder)
    const beforeId =
      side === 'after'
        ? (sorted.slice(index + 1).find((p) => p.id !== drag.id)?.id ?? null)
        : reorder
    const plan = reorderProjects(sorted, drag.id, beforeId)
    if (plan !== null) {
      actions.reorder.mutate({ id: drag.id, after: plan.after, order: plan.projects })
    }
  }

  return {
    state: candidate === null ? null : state,
    candidate,
    handlers: {
      onDragEnter: track,
      onDragOver: track,
      onDragLeave: (event) => {
        const related = event.relatedTarget
        if (related instanceof Node && event.currentTarget.contains(related)) return
        setState(null)
      },
      onDrop: drop,
    },
  }
}
