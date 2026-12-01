import type { DragEvent, MouseEvent } from 'react'
import { endDrag, startWorkflowDrag, useProjectUi } from '@/features/projects'
import type { WorkflowSummary } from '@/shared/api/contract'

export function isPickClick(event: MouseEvent): boolean {
  return event.shiftKey || event.metaKey || event.ctrlKey
}

export function useCardDrag(
  workflow: WorkflowSummary,
  readOnly: boolean,
  dragIds: () => readonly string[],
) {
  const dragging = useProjectUi(
    (state) => state.drag?.kind === 'workflows' && state.drag.ids.includes(workflow.id),
  )
  return {
    dragging,
    props: {
      draggable: !readOnly,
      onDragStart: (event: DragEvent<HTMLDivElement>) => {
        startWorkflowDrag(event, dragIds())
      },
      onDragEnd: endDrag,
    },
  }
}
