import { useReactFlow } from '@xyflow/react'
import { useMemo } from 'react'
import { withExampleContent, type Id } from '@agentis/core'
import { NODE_SIZE, organizeLayout } from '@agentis/core/layout'
import { useWorkspaceStore } from '@/features/workspace'
import { useEffectsStore } from '@/shared/motion'
import { announce } from '@/shared/ui/toastStore'
import { addNodeAt, deleteSelection, duplicateSelection } from './canvasActions'
import { useCanvasUi } from './canvasUiStore'
import type { FlowEdge, FlowNode } from './graph'
import {
  DOCK_INSET,
  fitPadding,
  inspectorInset,
  libraryInset,
  shiftToReveal,
  TOP_BAR_INSET,
} from './viewportFit'

const ORGANIZE_MS = 420
const FIT_DURATION = 400

export interface CanvasCommands {
  addNode: (kind: 'agent' | 'skill') => void
  deleteSelection: (onConfirmed?: () => void) => void
  duplicateSelection: () => void
  selectAll: () => void
  organize: () => void
  fit: () => void
  zoomIn: () => void
  zoomOut: () => void
  centerOn: (id: Id) => void
  revealNode: (id: Id, options: { inspectorOpen: boolean }) => void
  loadExample: () => void
  toFlowPosition: (point: { x: number; y: number }) => { x: number; y: number }
}

export function useCanvasCommands(): CanvasCommands {
  const flow = useReactFlow<FlowNode, FlowEdge>()

  return useMemo(() => {
    function viewportCenter(): { x: number; y: number } {
      const pane = document.querySelector('.react-flow')
      const rect = pane?.getBoundingClientRect()
      const screen = rect
        ? { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }
        : { x: window.innerWidth / 2, y: window.innerHeight / 2 }
      return flow.screenToFlowPosition(screen)
    }

    function fit(): void {
      void flow.fitView({
        padding: fitPadding(useCanvasUi.getState().libraryCollapsed),
        duration: FIT_DURATION,
      })
    }

    function organize(): void {
      const ws = useWorkspaceStore.getState().workspace
      if (ws === null) return
      const moves = organizeLayout(ws)
      if (moves.length === 0) return
      const reduced = useEffectsStore.getState().preference === 'reduced'
      const finish = (): void => {
        useWorkspaceStore.getState().moveNodes(moves)
        fit()
      }
      if (reduced) {
        finish()
        return
      }
      const target = new Map(moves.map((move) => [move.id, move.position]))
      const origin = new Map(flow.getNodes().map((node) => [node.id, node.position]))
      const startedAt = performance.now()
      let cancelled = false
      const cancel = (): void => {
        cancelled = true
      }
      window.addEventListener('pointerdown', cancel, { capture: true, once: true })
      window.addEventListener('keydown', cancel, { capture: true, once: true })
      const step = (now: number): void => {
        const t = Math.min(1, (now - startedAt) / ORGANIZE_MS)
        const eased = 1 - (1 - t) ** 3
        void flow.setNodes((nodes) =>
          nodes.map((node) => {
            const to = target.get(node.id)
            const from = origin.get(node.id)
            if (to === undefined || from === undefined) return node
            return {
              ...node,
              position: {
                x: from.x + (to.x - from.x) * eased,
                y: from.y + (to.y - from.y) * eased,
              },
            }
          }),
        )
        if (t < 1 && !cancelled) {
          requestAnimationFrame(step)
          return
        }
        window.removeEventListener('pointerdown', cancel, { capture: true })
        window.removeEventListener('keydown', cancel, { capture: true })
        finish()
      }
      requestAnimationFrame(step)
    }

    function revealNode(id: Id, options: { inspectorOpen: boolean }): void {
      const ws = useWorkspaceStore.getState().workspace
      const pane = document.querySelector('.react-flow')
      if (ws === null || pane === null) return
      const agent = ws.agents.find((item) => item.id === id)
      if (agent === undefined) return
      const measured = flow.getNode(id)?.measured
      const width = measured?.width ?? NODE_SIZE.agent.width
      const height = measured?.height ?? NODE_SIZE.agent.height
      const { x, y, zoom } = flow.getViewport()
      const left = agent.position.x * zoom + x
      const top = agent.position.y * zoom + y
      const rect = pane.getBoundingClientRect()
      const { dx, dy } = shiftToReveal(
        { left, top, right: left + width * zoom, bottom: top + height * zoom },
        {
          width: rect.width,
          height: rect.height,
          insetLeft: libraryInset(useCanvasUi.getState().libraryCollapsed),
          insetRight: options.inspectorOpen ? inspectorInset(window.innerWidth) : 0,
          insetBottom: DOCK_INSET,
          insetTop: TOP_BAR_INSET,
          margin: 24,
        },
      )
      if (dx === 0 && dy === 0) return
      const reduced = useEffectsStore.getState().preference === 'reduced'
      void flow.setViewport({ x: x + dx, y: y + dy, zoom }, { duration: reduced ? 0 : 300 })
    }

    return {
      addNode: (kind) => {
        addNodeAt(kind, viewportCenter())
      },
      deleteSelection: (onConfirmed) => {
        void deleteSelection(onConfirmed)
      },
      duplicateSelection,
      selectAll: () => {
        const ws = useWorkspaceStore.getState().workspace
        if (ws === null) return
        useWorkspaceStore.getState().select({
          nodeIds: ws.agents.map((agent) => agent.id),
          linkIds: [],
        })
      },
      organize,
      fit,
      zoomIn: () => {
        void flow.zoomIn({ duration: 200 })
      },
      zoomOut: () => {
        void flow.zoomOut({ duration: 200 })
      },
      centerOn: (id) => {
        if (flow.getNode(id) === undefined) return
        void flow.fitView({ nodes: [{ id }], duration: 300, maxZoom: 1.2, padding: 0.8 })
      },
      revealNode,
      toFlowPosition: (point) => flow.screenToFlowPosition(point),
      loadExample: () => {
        const store = useWorkspaceStore.getState()
        const ws = store.workspace
        if (ws === null) return
        const example = withExampleContent(ws)
        useCanvasUi
          .getState()
          .markFresh(
            [...example.agents.map((a) => a.id), ...example.skills.map((s) => s.id)],
            [
              ...example.links.map((link) => link.id),
              ...example.delegations.map((item) => item.id),
            ],
          )
        store.commitWorkspace(example)
        announce('Exemplo carregado')
        setTimeout(fit, 80)
      },
    }
  }, [flow])
}
