import type { LiveAgent, LiveEdge } from '@/shared/api/contract'

export const STAGE_W = 1000
export const STAGE_H = 620

export interface StagePoint {
  x: number
  y: number
}

export interface StageLayout {
  core: StagePoint | null
  nodes: Map<string, StagePoint>
  links: { from: string; to: string; fromCore: boolean }[]
}

const CENTER: StagePoint = { x: STAGE_W / 2, y: STAGE_H / 2 }
const RADIUS_X = 320
const RADIUS_Y = 205

function ring(count: number, index: number, offset: number): StagePoint {
  const angle = -Math.PI / 2 + offset + (index / Math.max(1, count)) * Math.PI * 2
  return {
    x: Math.round(CENTER.x + Math.cos(angle) * RADIUS_X),
    y: Math.round(CENTER.y + Math.sin(angle) * RADIUS_Y),
  }
}

function ordered(agents: LiveAgent[], edges: LiveEdge[], roots: string[]): string[] {
  const seen = new Set<string>()
  const queue = [...roots]
  const order: string[] = []
  while (queue.length > 0) {
    const key = queue.shift()
    if (key === undefined || seen.has(key)) continue
    seen.add(key)
    order.push(key)
    for (const edge of edges) if (edge.from === key) queue.push(edge.to)
  }
  for (const agent of agents) if (!seen.has(agent.key)) order.push(agent.key)
  return order
}

export function stageLayout(agents: LiveAgent[], edges: LiveEdge[]): StageLayout {
  const keys = new Set(agents.map((agent) => agent.key))
  const valid = edges.filter((edge) => keys.has(edge.from) && keys.has(edge.to))
  const targets = new Set(valid.map((edge) => edge.to))
  const roots = agents.filter((agent) => !targets.has(agent.key)).map((agent) => agent.key)
  const nodes = new Map<string, StagePoint>()

  const [onlyRoot] = roots
  if (roots.length === 1 && onlyRoot !== undefined && agents.length > 1) {
    nodes.set(onlyRoot, CENTER)
    const others = ordered(agents, valid, roots).filter((key) => key !== onlyRoot)
    others.forEach((key, index) => nodes.set(key, ring(others.length, index, 0)))
    return {
      core: null,
      nodes,
      links: valid.map((edge) => ({ ...edge, fromCore: false })),
    }
  }

  const order = ordered(agents, valid, roots)
  const offset = order.length === 2 ? Math.PI / 2 : 0
  order.forEach((key, index) => nodes.set(key, ring(order.length, index, offset)))
  return {
    core: CENTER,
    nodes,
    links: [
      ...roots.map((key) => ({ from: 'core', to: key, fromCore: true })),
      ...valid.map((edge) => ({ ...edge, fromCore: false })),
    ],
  }
}

export function percentOf(point: StagePoint): { left: string; top: string } {
  return {
    left: `${((point.x / STAGE_W) * 100).toFixed(3)}%`,
    top: `${((point.y / STAGE_H) * 100).toFixed(3)}%`,
  }
}
