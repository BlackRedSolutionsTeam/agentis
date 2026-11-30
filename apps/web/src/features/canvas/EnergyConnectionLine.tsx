import { getBezierPath, type ConnectionLineComponentProps } from '@xyflow/react'
import { useWorkspaceStore } from '@/features/workspace'
import { AGENT_COLOR_HEX, SKILL_COLOR_HEX } from '@/shared/ui/agentVisuals'

export function EnergyConnectionLine({
  fromX,
  fromY,
  toX,
  toY,
  fromPosition,
  toPosition,
  fromNode,
  fromHandle,
  toNode,
  connectionStatus,
}: ConnectionLineComponentProps) {
  const [path] = getBezierPath({
    sourceX: fromX,
    sourceY: fromY,
    sourcePosition: fromPosition,
    targetX: toX,
    targetY: toY,
    targetPosition: toPosition,
    curvature: 0.32,
  })
  const agentColor = useWorkspaceStore(
    (state) => state.workspace?.agents.find((agent) => agent.id === fromNode.id)?.color,
  )
  const reverse = fromHandle.type === 'target'
  const color = agentColor === undefined ? SKILL_COLOR_HEX : AGENT_COLOR_HEX[agentColor]
  const state = connectionStatus ?? 'idle'
  const delegation = fromNode.type === 'agent' && toNode?.type === 'agent'

  return (
    <g
      className="energy-conn"
      data-state={state}
      data-kind={delegation ? 'delegation' : undefined}
      data-reverse={reverse ? '' : undefined}
      style={{ color }}
    >
      <path d={path} className="energy-conn-glow" />
      <path d={path} className="energy-conn-dash" />
      <circle className="energy-conn-tip" cx={toX} cy={toY} r={5} />
    </g>
  )
}
