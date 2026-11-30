import { NODE_SIZE, organizeLayout } from '../layout'
import { moveNodes } from '../ops/workspace'
import type { Id, Position, Workspace } from '../types'

const GRID = 12
const GAP = 96

function snap(value: number): number {
  return Math.round(value / GRID) * GRID
}

function subgraph(ws: Workspace, ids: ReadonlySet<Id>): Workspace {
  return {
    ...ws,
    agents: ws.agents.filter((agent) => ids.has(agent.id)),
    skills: ws.skills.filter((skill) => ids.has(skill.id)),
    links: ws.links.filter((link) => ids.has(link.agentId) && ids.has(link.skillId)),
    delegations: ws.delegations.filter(
      (delegation) => ids.has(delegation.fromAgentId) && ids.has(delegation.toAgentId),
    ),
  }
}

function boundsOf(ws: Workspace, excluded: ReadonlySet<Id>): { right: number; top: number } | null {
  const boxes = [
    ...ws.agents.map((agent) => ({
      id: agent.id,
      at: agent.position,
      width: NODE_SIZE.agent.width,
    })),
    ...ws.skills.map((skill) => ({
      id: skill.id,
      at: skill.position,
      width: NODE_SIZE.skill.width,
    })),
  ].filter((box) => !excluded.has(box.id))
  if (boxes.length === 0) return null
  return {
    right: Math.max(...boxes.map((box) => box.at.x + box.width)),
    top: Math.min(...boxes.map((box) => box.at.y)),
  }
}

export function organizeAll(ws: Workspace): { workspace: Workspace; moved: number } {
  const moves = organizeLayout(ws)
  return { workspace: moveNodes(ws, moves), moved: moves.length }
}

export function placeNodes(
  ws: Workspace,
  ids: ReadonlySet<Id>,
): { workspace: Workspace; moved: number } {
  if (ids.size === 0) return { workspace: ws, moved: 0 }
  const moves = organizeLayout(subgraph(ws, ids))
  if (moves.length === 0) return { workspace: ws, moved: 0 }
  const placed = boundsOf(ws, ids)
  if (placed === null) return { workspace: moveNodes(ws, moves), moved: moves.length }
  const minX = Math.min(...moves.map((move) => move.position.x))
  const minY = Math.min(...moves.map((move) => move.position.y))
  const dx = snap(placed.right + GAP) - minX
  const dy = snap(placed.top) - minY
  const shifted = moves.map((move) => ({
    id: move.id,
    position: { x: move.position.x + dx, y: move.position.y + dy },
  }))
  return { workspace: moveNodes(ws, shifted), moved: shifted.length }
}

function isOrigin(position: Position): boolean {
  return position.x === 0 && position.y === 0
}

export function unplacedNodeIds(ws: Workspace): Set<Id> {
  return new Set([
    ...ws.agents.filter((agent) => isOrigin(agent.position)).map((agent) => agent.id),
    ...ws.skills.filter((skill) => isOrigin(skill.position)).map((skill) => skill.id),
  ])
}
