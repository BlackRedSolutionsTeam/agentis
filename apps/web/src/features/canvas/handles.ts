import { Position } from '@xyflow/react'

export interface HandleSpec {
  id: 'in' | 'out'
  type: 'source' | 'target'
  position: Position
}

export const AGENT_HANDLES: readonly HandleSpec[] = [
  { id: 'in', type: 'target', position: Position.Left },
  { id: 'out', type: 'source', position: Position.Right },
]

export const SKILL_HANDLES: readonly HandleSpec[] = [
  { id: 'in', type: 'target', position: Position.Left },
]
