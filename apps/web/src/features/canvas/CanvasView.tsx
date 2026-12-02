import '@xyflow/react/dist/style.css'
import './canvas.css'
import {
  applyNodeChanges,
  Background,
  BackgroundVariant,
  ConnectionMode,
  MiniMap,
  ReactFlow,
  useReactFlow,
  useStore,
  type EdgeChange,
  type NodeChange,
  type OnConnectEnd,
} from '@xyflow/react'
import { AnimatePresence } from 'motion/react'
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { type Id, type Workspace, analyzeDelegations } from '@agentis/core'
import { useWorkspaceStore } from '@/features/workspace'
import { STAGGER, useEffectsLevel, useEffectsStore } from '@/shared/motion'
import { AGENT_COLOR_HEX } from '@/shared/ui/agentVisuals'
import { cn } from '@/shared/ui/cn'
import { readSavedViewport, writeSavedViewport } from '@/shared/platform/storage/viewportMemory'
import { useLayerStore } from '@/shared/ui/layerStore'
import { addNodeAt, connectNodes, giveSkillAccess } from './canvasActions'
import { useCanvasUi } from './canvasUiStore'
import { CanvasControls } from './CanvasControls'
import { ConnectDropMenu } from './ConnectDropMenu'
import { DelegationEdge } from './DelegationEdge'
import { resolveConnection } from './connectionRules'
import { DRAG_MIME, Dock } from './Dock'
import { EmptyState } from './EmptyState'
import { EnergyConnectionLine } from './EnergyConnectionLine'
import { nextFxLevel, resolveFxLevel, zoomBandOf, type AutoFxLevel } from './fxLevel'
import { pickInitialView, type PlacedNode } from './initialView'
import { issuesByNode, stableIssues } from './issues'
import { buildEdges, buildNodes, type FlowEdge, type FlowNode } from './graph'
import { AgentNode } from './AgentNode'
import { CascadeContext, IssuesContext, RolesContext, type CascadeEntry } from './nodeContexts'
import { SKILL_MIME } from './skillDrag'
import { useCanvasCommands } from './useCanvasCommands'
import { fitPadding, libraryInset } from './viewportFit'

const nodeTypes = { agent: AgentNode }
const edgeTypes = { delegation: DelegationEdge }
const EMPTY_CASCADE: ReadonlyMap<Id, CascadeEntry> = new Map()
const CASCADE_CLEAR_MS = 1500
const SNAP_GRID: [number, number] = [12, 12]
const SEMANTIC_ZOOM = 0.6
const PRO_OPTIONS = { hideAttribution: true }

function initialCascade(ws: Workspace): ReadonlyMap<Id, CascadeEntry> {
  const ids = ws.agents.map((agent) => agent.id)
  if (ids.length === 0) return EMPTY_CASCADE
  const staggered = ids.length <= STAGGER.maxItems
  return new Map(
    ids.map((id, index): [Id, CascadeEntry] => [
      id,
      staggered
        ? { delay: (index * STAGGER.stepMs) / 1000, mode: 'spring' }
        : { delay: 0, mode: 'fade' },
    ]),
  )
}

function placedNodes(ws: Workspace): PlacedNode[] {
  return ws.agents.map((agent): PlacedNode => ({ ...agent.position, kind: 'agent' }))
}

function agentAt(x: number, y: number): Id | null {
  const element = document.elementFromPoint(x, y)?.closest<HTMLElement>('.react-flow__node-agent')
  return element?.dataset.id ?? null
}

function selectedSet(ids: readonly Id[]): ReadonlySet<Id> {
  return new Set(ids)
}

export function CanvasView() {
  const ws = useWorkspaceStore((state) => state.workspace)
  if (ws === null) return null
  return <Canvas ws={ws} />
}

interface CanvasProps {
  ws: Workspace
}

function Canvas({ ws }: CanvasProps) {
  const selection = useWorkspaceStore((state) => state.selection)
  const locked = useCanvasUi((state) => state.locked)
  const readOnly = useWorkspaceStore((state) => state.readOnly)
  const frozen = locked || readOnly
  const draggingSkill = useCanvasUi((state) => state.draggingSkillId !== null)
  const layerOpen = useLayerStore((state) => state.stack.length > 0)
  const commands = useCanvasCommands()
  const reduced = useEffectsLevel() === 'reduced'
  const energy = useEffectsStore((state) => state.energy)
  const containerRef = useRef<HTMLDivElement>(null)
  const flow = useReactFlow()
  const [initialView] = useState(() =>
    pickInitialView(placedNodes(ws), readSavedViewport(ws.id), {
      width: window.innerWidth,
      height: window.innerHeight,
    }),
  )

  const [roles, setRoles] = useState(() => ({
    agents: ws.agents,
    delegations: ws.delegations,
    analysis: analyzeDelegations(ws),
  }))
  let analysis = roles.analysis
  if (roles.agents !== ws.agents || roles.delegations !== ws.delegations) {
    analysis = analyzeDelegations(ws)
    setRoles({ agents: ws.agents, delegations: ws.delegations, analysis })
  }

  const [nodes, setNodes] = useState<FlowNode[]>(() =>
    buildNodes(ws, selectedSet(selection.nodeIds), [], analysis),
  )
  const [source, setSource] = useState({
    agents: ws.agents,
    skills: ws.skills,
    links: ws.links,
    delegations: ws.delegations,
    selected: selection.nodeIds,
  })
  if (
    source.agents !== ws.agents ||
    source.skills !== ws.skills ||
    source.links !== ws.links ||
    source.delegations !== ws.delegations ||
    source.selected !== selection.nodeIds
  ) {
    setSource({
      agents: ws.agents,
      skills: ws.skills,
      links: ws.links,
      delegations: ws.delegations,
      selected: selection.nodeIds,
    })
    setNodes((previous) => buildNodes(ws, selectedSet(selection.nodeIds), previous, analysis))
  }

  const [issueCache, setIssueCache] = useState(() => ({
    agents: ws.agents,
    skills: ws.skills,
    links: ws.links,
    map: issuesByNode(ws),
  }))
  let issues = issueCache.map
  if (
    issueCache.agents !== ws.agents ||
    issueCache.skills !== ws.skills ||
    issueCache.links !== ws.links
  ) {
    issues = stableIssues(issueCache.map, issuesByNode(ws))
    setIssueCache({ agents: ws.agents, skills: ws.skills, links: ws.links, map: issues })
  }

  const edges = useMemo(
    () => buildEdges(ws, selectedSet(selection.linkIds)),
    [ws, selection.linkIds],
  )

  const [cascade, setCascade] = useState(() => initialCascade(ws))
  useEffect(() => {
    const timer = setTimeout(() => {
      setCascade(EMPTY_CASCADE)
    }, CASCADE_CLEAR_MS)
    return () => {
      clearTimeout(timer)
    }
  }, [])

  const edgeCount = ws.delegations.length
  const [auto, setAuto] = useState<AutoFxLevel>(() => nextFxLevel(edgeCount, null))
  const nextAuto = nextFxLevel(edgeCount, auto)
  if (nextAuto !== auto) setAuto(nextAuto)
  const zoomBand = useStore((state) => zoomBandOf(state.transform[2]))
  const farZoom = useStore((state) => state.transform[2] < SEMANTIC_ZOOM)
  const fx = resolveFxLevel(reduced, energy, auto, zoomBand)
  useEffect(() => {
    useCanvasUi.getState().setFxLevel(fx)
  }, [fx])
  useEffect(() => {
    useCanvasUi.getState().setZoomBand(zoomBand)
  }, [zoomBand])

  const [windowHidden, setWindowHidden] = useState(false)
  useEffect(() => {
    const update = (): void => {
      setWindowHidden(document.visibilityState === 'hidden' || !document.hasFocus())
    }
    document.addEventListener('visibilitychange', update)
    window.addEventListener('blur', update)
    window.addEventListener('focus', update)
    return () => {
      document.removeEventListener('visibilitychange', update)
      window.removeEventListener('blur', update)
      window.removeEventListener('focus', update)
    }
  }, [])
  const paused = windowHidden || layerOpen
  useEffect(() => {
    containerRef.current?.querySelectorAll('svg').forEach((svg) => {
      if (paused) svg.pauseAnimations()
      else svg.unpauseAnimations()
    })
  }, [paused, edges.length])

  const onNodesChange = useCallback((changes: NodeChange<FlowNode>[]) => {
    setNodes((previous) => applyNodeChanges(changes, previous))
    const picks = changes.filter((change) => change.type === 'select')
    if (picks.length === 0) return
    const store = useWorkspaceStore.getState()
    const next = new Set(store.selection.nodeIds)
    picks.forEach((change) => {
      if (change.selected) next.add(change.id)
      else next.delete(change.id)
    })
    store.select({ nodeIds: [...next], linkIds: store.selection.linkIds })
  }, [])

  const onEdgesChange = useCallback((changes: EdgeChange<FlowEdge>[]) => {
    const picks = changes.filter((change) => change.type === 'select')
    if (picks.length === 0) return
    const store = useWorkspaceStore.getState()
    const next = new Set(store.selection.linkIds)
    picks.forEach((change) => {
      if (change.selected) next.add(change.id)
      else next.delete(change.id)
    })
    store.select({ nodeIds: store.selection.nodeIds, linkIds: [...next] })
  }, [])

  const isValidConnection = useCallback((connection: { source: string; target: string }) => {
    const current = useWorkspaceStore.getState().workspace
    return current !== null && resolveConnection(current, connection).ok
  }, [])

  const onConnectEnd = useCallback<OnConnectEnd>(
    (event, state) => {
      if (state.toNode !== null || state.fromNode === null || state.fromHandle === null) return
      const point = 'changedTouches' in event ? event.changedTouches[0] : event
      if (point === undefined) return
      const current = useWorkspaceStore.getState().workspace
      const fromNode = state.fromNode
      const agent = current?.agents.find((item) => item.id === fromNode.id)
      const origin = state.fromHandle.type === 'source' ? 'agent-out' : 'agent-in'
      const client = { x: point.clientX, y: point.clientY }
      const handle = flow.flowToScreenPosition(state.from)
      useCanvasUi.getState().openDropMenu({
        originId: fromNode.id,
        origin,
        client,
        flow: flow.screenToFlowPosition(client),
        from: handle,
        color: AGENT_COLOR_HEX[agent?.color ?? 'cyan'],
      })
    },
    [flow],
  )

  useEffect(
    () => () => {
      useCanvasUi.getState().closeDropMenu()
    },
    [],
  )

  const empty = ws.agents.length === 0
  const libraryCollapsed = useCanvasUi((state) => state.libraryCollapsed)
  const leftInset = libraryInset(libraryCollapsed)
  const startsFitted = !empty && initialView === null

  return (
    <CascadeContext value={cascade}>
      <IssuesContext value={issues}>
        <RolesContext value={analysis}>
          <div
            ref={containerRef}
            className="canvas-root"
            data-fx-paused={paused ? '' : undefined}
            data-far={farZoom ? '' : undefined}
            data-skill-drag={draggingSkill ? '' : undefined}
            data-readonly={readOnly ? '' : undefined}
            style={{ '--library-inset': `${leftInset}px` } as CSSProperties}
            onDragOver={(event) => {
              if (readOnly) return
              if (event.dataTransfer.types.includes(SKILL_MIME)) {
                event.preventDefault()
                const target = agentAt(event.clientX, event.clientY)
                useCanvasUi.getState().setSkillDropTarget(target)
                event.dataTransfer.dropEffect = target === null ? 'none' : 'link'
                return
              }
              if (!event.dataTransfer.types.includes(DRAG_MIME)) return
              event.preventDefault()
              event.dataTransfer.dropEffect = 'copy'
            }}
            onDragLeave={(event) => {
              if (event.currentTarget.contains(event.relatedTarget as Node | null)) return
              useCanvasUi.getState().setSkillDropTarget(null)
            }}
            onDrop={(event) => {
              if (readOnly) return
              const skillId = event.dataTransfer.getData(SKILL_MIME)
              if (skillId.length > 0) {
                event.preventDefault()
                const target = agentAt(event.clientX, event.clientY)
                useCanvasUi.getState().endSkillDrag()
                if (target !== null) giveSkillAccess(target, skillId)
                return
              }
              const kind = event.dataTransfer.getData(DRAG_MIME)
              if (kind !== 'agent') return
              event.preventDefault()
              addNodeAt(kind, commands.toFlowPosition({ x: event.clientX, y: event.clientY }))
            }}
          >
            <div className="canvas-backdrop" aria-hidden="true" />
            <div className="canvas-vignette" aria-hidden="true" />
            <ReactFlow<FlowNode, FlowEdge>
              nodes={nodes}
              edges={edges}
              nodeTypes={nodeTypes}
              edgeTypes={edgeTypes}
              onNodesChange={onNodesChange}
              onEdgesChange={onEdgesChange}
              onConnect={(connection) => {
                connectNodes(connection.source, connection.target)
              }}
              onConnectEnd={onConnectEnd}
              isValidConnection={isValidConnection}
              connectionMode={ConnectionMode.Loose}
              connectionLineComponent={EnergyConnectionLine}
              connectionRadius={36}
              onNodeDragStop={(_event, _node, dragged) => {
                useWorkspaceStore
                  .getState()
                  .moveNodes(dragged.map((node) => ({ id: node.id, position: node.position })))
              }}
              onNodeMouseEnter={(_event, node) => {
                useCanvasUi.getState().setHovered(node.id)
              }}
              onNodeMouseLeave={() => {
                useCanvasUi.getState().setHovered(null)
              }}
              onPaneClick={() => {
                useWorkspaceStore.getState().clearSelection()
              }}
              onMoveEnd={(event, viewport) => {
                if (event !== null) writeSavedViewport(ws.id, viewport)
              }}
              defaultViewport={initialView ?? undefined}
              fitView={startsFitted}
              fitViewOptions={{ padding: fitPadding(libraryCollapsed), maxZoom: 1 }}
              panOnScroll
              zoomOnScroll={false}
              zoomOnPinch
              selectionOnDrag
              panOnDrag={[1, 2]}
              panActivationKeyCode="Space"
              zoomActivationKeyCode={['Meta', 'Control']}
              multiSelectionKeyCode={['Meta', 'Shift']}
              snapToGrid
              snapGrid={SNAP_GRID}
              minZoom={0.1}
              maxZoom={2}
              onlyRenderVisibleElements
              deleteKeyCode={null}
              nodesDraggable={!frozen}
              nodesConnectable={!frozen}
              proOptions={PRO_OPTIONS}
              colorMode="dark"
              className="canvas-flow"
            >
              <Background
                id="dots"
                variant={BackgroundVariant.Dots}
                gap={24}
                size={1.2}
                color="rgb(120 140 190 / 0.22)"
              />
              <Background
                id="major"
                variant={BackgroundVariant.Lines}
                gap={120}
                lineWidth={0.5}
                color="rgb(120 140 190 / 0.07)"
              />
              <MiniMap
                className={cn('canvas-minimap', empty && 'is-hidden')}
                position="bottom-left"
                style={{ width: 180, height: 120 }}
                pannable
                zoomable
                maskColor="rgb(6 8 15 / 0.7)"
                nodeColor={(node) => {
                  const agent = useWorkspaceStore
                    .getState()
                    .workspace?.agents.find((item) => item.id === node.id)
                  return `${AGENT_COLOR_HEX[agent?.color ?? 'cyan']}8c`
                }}
                nodeStrokeWidth={0}
                nodeBorderRadius={6}
                maskStrokeColor="rgb(34 211 238 / 0.55)"
                maskStrokeWidth={1.5}
                ariaLabel="Minimapa"
              />
              <CanvasControls />
            </ReactFlow>
            <AnimatePresence>
              {empty && !readOnly && (
                <EmptyState
                  key="empty"
                  onCreateAgent={() => {
                    commands.addNode('agent')
                  }}
                  onCreateSkill={() => {
                    commands.addNode('skill')
                  }}
                  onLoadExample={commands.loadExample}
                />
              )}
            </AnimatePresence>
            <ConnectDropMenu />
            {!readOnly && <Dock />}
          </div>
        </RolesContext>
      </IssuesContext>
    </CascadeContext>
  )
}
