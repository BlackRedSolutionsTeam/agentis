import type { Id } from '@agentis/core'
import { useWorkspaceStore } from '@/features/workspace'
import { useCanvasUi } from './canvasUiStore'

export type EdgeIntensity = 'idle' | 'related' | 'selected' | 'dimmed'

type Focus = 'none' | 'related' | 'dimmed'

function focusOf(focusId: Id | null, source: Id, target: Id): Focus {
  if (focusId === null) return 'none'
  return focusId === source || focusId === target ? 'related' : 'dimmed'
}

export function useEdgeIntensity(source: Id, target: Id, selected: boolean): EdgeIntensity {
  const hover = useCanvasUi((state) => focusOf(state.hoveredNodeId, source, target))
  const focus = useWorkspaceStore((state): Focus => {
    const ids = state.selection.nodeIds
    if (ids.length === 0) return 'none'
    return ids.some((id) => id === source || id === target) ? 'related' : 'dimmed'
  })
  if (selected) return 'selected'
  if (hover !== 'none') return hover
  return focus === 'none' ? 'idle' : focus
}
