import { BaseEdge, getBezierPath, type EdgeProps } from '@xyflow/react'
import { memo, useEffect } from 'react'
import { useWorkspaceStore } from '@/features/workspace'
import { ENERGY, quantize } from '@/shared/motion'
import { AGENT_COLOR_HEX, SKILL_COLOR_HEX } from '@/shared/ui/agentVisuals'
import { useCanvasUi } from './canvasUiStore'
import { cometBudgetPerEdge } from './fxLevel'
import { EdgeDeleteButton } from './EdgeDeleteButton'
import { EnergyPath } from './EnergyPath'
import type { EnergyFlowEdge } from './graph'
import { useEdgeIntensity } from './useEdgeIntensity'

const CURVATURE = 0.32
const CURVE_LENGTH_FACTOR = 1.15

export const EnergyEdge = memo(function EnergyEdge({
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
}: EdgeProps<EnergyFlowEdge>) {
  const [path, midX, midY] = getBezierPath({
    sourceX,
    sourceY,
    sourcePosition,
    targetX,
    targetY,
    targetPosition,
    curvature: CURVATURE,
  })
  const agentColor = useWorkspaceStore(
    (state) => state.workspace?.agents.find((agent) => agent.id === source)?.color ?? 'cyan',
  )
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
        from={AGENT_COLOR_HEX[agentColor]}
        to={SKILL_COLOR_HEX}
        intensity={intensity}
        fx={fx}
        particles={particles}
        cometBudget={cometBudget}
        fresh={fresh}
        leaving={leaving}
        cycle={cycle}
        onRailEnd={onRailEnd}
      />
      <BaseEdge id={id} path={path} interactionWidth={22} style={{ stroke: 'transparent' }} />
      {selected === true && !leaving && <EdgeDeleteButton id={id} x={midX} y={midY} />}
    </>
  )
})
