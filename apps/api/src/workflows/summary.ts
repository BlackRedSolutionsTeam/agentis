import type { Workspace } from '@agentis/core'
import { API_LIMITS, type ThumbnailDto, type ThumbnailEdgeDto } from '../contract'

export interface WorkspaceCounts {
  agentCount: number
  skillCount: number
  linkCount: number
  delegationCount: number
}

export function workspaceCounts(ws: Workspace): WorkspaceCounts {
  return {
    agentCount: ws.agents.length,
    skillCount: ws.skills.length,
    linkCount: ws.links.length,
    delegationCount: ws.delegations.length,
  }
}

interface PlacedNode {
  id: string
  kind: 'agent' | 'skill'
  x: number
  y: number
}

function pickNodes(ws: Workspace): PlacedNode[] {
  const agents = ws.agents.map((agent): PlacedNode => ({
    id: agent.id,
    kind: 'agent',
    ...agent.position,
  }))
  const skills = ws.skills.map((skill): PlacedNode => ({
    id: skill.id,
    kind: 'skill',
    ...skill.position,
  }))
  return [...agents, ...skills].slice(0, API_LIMITS.thumbnailMaxNodes)
}

function scaleTo(nodes: readonly PlacedNode[]): (node: PlacedNode) => { x: number; y: number } {
  const xs = nodes.map((node) => node.x)
  const ys = nodes.map((node) => node.y)
  const minX = Math.min(...xs)
  const minY = Math.min(...ys)
  const width = Math.max(...xs) - minX
  const height = Math.max(...ys) - minY
  const span = Math.max(width, height)
  const factor = span === 0 ? 0 : API_LIMITS.thumbnailScale / span
  const offsetX = (API_LIMITS.thumbnailScale - width * factor) / 2
  const offsetY = (API_LIMITS.thumbnailScale - height * factor) / 2
  return (node) => ({
    x: Math.round(offsetX + (node.x - minX) * factor),
    y: Math.round(offsetY + (node.y - minY) * factor),
  })
}

function pickEdges(ws: Workspace, indexOf: ReadonlyMap<string, number>): ThumbnailEdgeDto[] {
  const edges: ThumbnailEdgeDto[] = []
  const add = (fromId: string, toId: string, kind: ThumbnailEdgeDto['kind']): void => {
    const from = indexOf.get(fromId)
    const to = indexOf.get(toId)
    if (from !== undefined && to !== undefined) edges.push({ from, to, kind })
  }
  for (const link of ws.links) add(link.agentId, link.skillId, 'skill')
  for (const delegation of ws.delegations) {
    add(delegation.fromAgentId, delegation.toAgentId, 'delegation')
  }
  return edges.slice(0, API_LIMITS.thumbnailMaxEdges)
}

export function buildThumbnail(ws: Workspace): ThumbnailDto | null {
  const nodes = pickNodes(ws)
  if (nodes.length === 0) return null
  const place = scaleTo(nodes)
  const indexOf = new Map(nodes.map((node, index) => [node.id, index]))
  return {
    nodes: nodes.map((node) => ({ ...place(node), kind: node.kind })),
    edges: pickEdges(ws, indexOf),
  }
}
