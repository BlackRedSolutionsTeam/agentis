import { BaseEdge, EdgeLabelRenderer, getBezierPath, type EdgeProps } from '@xyflow/react'
import { RefreshCw } from 'lucide-react'
import { memo, useContext, useEffect } from 'react'
import { useWorkspaceStore } from '@/features/workspace'
import { ENERGY, quantize } from '@/shared/motion'
import { AGENT_COLOR_HEX } from '@/shared/ui/agentVisuals'
import { useCanvasUi } from './canvasUiStore'
import { EdgeDeleteButton } from './EdgeDeleteButton'
import { EnergyPath } from './EnergyPath'
import { cometBudgetPerEdge } from './fxLevel'
import type { DelegationFlowEdge } from './graph'
import { RolesContext } from './nodeContexts'
import { useEdgeIntensity } from './useEdgeIntensity'

const CURVATURE = 0.32
const CURVE_LENGTH_FACTOR = 1.15
const STEP_OFFSET = 12

export const DelegationEdge = memo(function DelegationEdge({
  id,
  source,
  target,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  selected,
}: EdgeProps<DelegationFlowEdge>) {
  const [path, midX, midY] = getBezierPath({
    sourceX,
    sourceY,
    sourcePosition,
    targetX,
    targetY,
    targetPosition,
    curvature: CURVATURE,
  })
  const fromColor = useWorkspaceStore(
    (state) => state.workspace?.agents.find((agent) => agent.id === source)?.color ?? 'cyan',
  )
  const toColor = useWorkspaceStore(
    (state) => state.workspace?.agents.find((agent) => agent.id === target)?.color ?? 'cyan',
  )
  const step = useWorkspaceStore(
    (state) => state.workspace?.delegations.find((delegation) => delegation.id === id)?.step,
  )
  const analysis = useContext(RolesContext)
  const component = analysis.componentOf.get(source)
  const inLoop = component !== undefined && component === analysis.componentOf.get(target)
  const intensity = useEdgeIntensity(source, target, selected === true)
  const fx = useCanvasUi((state) => state.fxLevel)
  const particles = useCanvasUi((state) => state.zoomBand === 'near')
  const cometBudget = useCanvasUi((state) => cometBudgetPerEdge(state.visibleEdgeCount))
  const fresh = useCanvasUi((state) => state.freshLinkIds.has(id))
  const leaving = useCanvasUi((state) => state.leavingLinkIds.has(id))
  const distance = Math.hypot(targetX - sourceX, targetY - sourceY)
  const cycle = quantize(
    (distance * CURVE_LENGTH_FACTOR) / ENERGY.speedPxPerS,
    ENERGY.fullDurationQuantum,
    ENERGY.minCycleSeconds,
    ENERGY.maxCycleSeconds,
  )

  useEffect(() => {
    useCanvasUi.getState().edgeMounted()
    return () => {
      useCanvasUi.getState().edgeUnmounted()
    }
  }, [])

  function onRailEnd(animationName: string): void {
    if (animationName !== 'energy-draw' || !fresh) return
    useCanvasUi.getState().pingNode(target)
  }

  return (
    <>
      <EnergyPath
        id={id}
        path={path}
        sx={sourceX}
        sy={sourceY}
        tx={targetX}
        ty={targetY}
        from={AGENT_COLOR_HEX[fromColor]}
        to={AGENT_COLOR_HEX[toColor]}
        intensity={intensity}
        fx={fx}
        particles={particles}
        cometBudget={cometBudget}
        fresh={fresh}
        leaving={leaving}
        cycle={cycle}
        variant="delegation"
        inLoop={inLoop}
        onRailEnd={onRailEnd}
      />
      <BaseEdge id={id} path={path} interactionWidth={22} style={{ stroke: 'transparent' }} />
      {step !== undefined && !leaving && selected !== true && (
        <EdgeLabelRenderer>
          <span
            className="edge-step-chip tabular nodrag nopan"
            title={`Etapa ${step}`}
            role="img"
            aria-label={`Etapa ${step}`}
            style={{
              transform: `translate(-50%, -50%) translate(${midX - (inLoop ? STEP_OFFSET : 0)}px, ${midY}px)`,
            }}
          >
            {step}
          </span>
        </EdgeLabelRenderer>
      )}
      {inLoop && !leaving && selected !== true && (
        <EdgeLabelRenderer>
          <span
            className="edge-cycle-chip nodrag nopan"
            title="Ciclo de delegação"
            role="img"
            aria-label="Ciclo de delegação"
            style={{
              transform: `translate(-50%, -50%) translate(${midX + (step === undefined ? 0 : STEP_OFFSET)}px, ${midY}px)`,
            }}
          >
            <RefreshCw size={10} aria-hidden="true" />
          </span>
        </EdgeLabelRenderer>
      )}
      {selected === true && !leaving && (
        <EdgeDeleteButton id={id} x={midX} y={midY} label="Desligar delegação" />
      )}
    </>
  )
})
