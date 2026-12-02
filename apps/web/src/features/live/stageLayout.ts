import { NODE_SIZE } from '@agentis/core/layout'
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
const MARGIN_X = 110
const TOP = 70
const BOTTOM = STAGE_H - 95
const GAP_X = 360
const GAP_Y = 175
const TIGHT_GAP_Y = 80
const STAGGER_X = 42

function columnsOf(agents: LiveAgent[], edges: LiveEdge[], roots: string[]): string[][] {
  const depth = new Map<string, number>()
  const order: string[] = []
  function walk(starts: string[], base: number): void {
    const queue = starts.filter((key) => !depth.has(key))
    for (const key of queue) depth.set(key, base)
    while (queue.length > 0) {
      const key = queue.shift()
      if (key === undefined) continue
      order.push(key)
      const next = (depth.get(key) ?? base) + 1
      for (const edge of edges) {
        if (edge.from !== key || depth.has(edge.to)) continue
        depth.set(edge.to, next)
        queue.push(edge.to)
      }
    }
  }
  walk(roots, 0)
  for (const agent of agents) walk([agent.key], 0)
  const columns: string[][] = []
  for (const key of order) {
    const index = depth.get(key) ?? 0
    columns[index] = [...(columns[index] ?? []), key]
  }
  return columns.filter((column) => column.length > 0)
}

function columnX(index: number, count: number): number {
  if (count <= 1) return CENTER.x
  const span = Math.min((count - 1) * GAP_X, STAGE_W - MARGIN_X * 2)
  return Math.round(CENTER.x - span / 2 + (index * span) / (count - 1))
}

function rowY(index: number, count: number): number {
  const middle = (TOP + BOTTOM) / 2
  if (count <= 1) return Math.round(middle)
  const span = Math.min((count - 1) * GAP_Y, BOTTOM - TOP)
  return Math.round(middle - span / 2 + (index * span) / (count - 1))
}

function place(columns: string[][], nodes: Map<string, StagePoint>, offset: number): void {
  const count = columns.length + offset
  columns.forEach((column, index) => {
    const x = columnX(index + offset, count)
    const tight = column.length > 1 && (BOTTOM - TOP) / (column.length - 1) < TIGHT_GAP_Y
    column.forEach((key, row) => {
      const stagger = tight ? (row % 2 === 0 ? -STAGGER_X : STAGGER_X) : 0
      nodes.set(key, { x: x + stagger, y: rowY(row, column.length) })
    })
  })
}

export interface StageGroups {
  bases: LiveAgent[]
  instances: Map<string, string[]>
  baseOf: Map<string, string>
}

export function stageGroups(agents: LiveAgent[]): StageGroups {
  const keys = new Set(agents.map((agent) => agent.key))
  const bases: LiveAgent[] = []
  const instances = new Map<string, string[]>()
  const baseOf = new Map<string, string>()
  for (const agent of agents) {
    const base = agent.instanceOf
    if (base === null || base === agent.key || !keys.has(base)) {
      bases.push(agent)
      continue
    }
    instances.set(base, [...(instances.get(base) ?? []), agent.key])
    baseOf.set(agent.key, base)
  }
  return { bases, instances, baseOf }
}

function withInstances(columns: string[][], instances: Map<string, string[]>): string[][] {
  return columns.map((column) => column.flatMap((key) => [key, ...(instances.get(key) ?? [])]))
}

export function stageLayout(agents: LiveAgent[], edges: LiveEdge[]): StageLayout {
  const keys = new Set(agents.map((agent) => agent.key))
  const valid = edges.filter((edge) => keys.has(edge.from) && keys.has(edge.to))
  const { bases, instances, baseOf } = stageGroups(agents)
  const baseEdges = valid.filter((edge) => !baseOf.has(edge.from) && !baseOf.has(edge.to))
  const targets = new Set(baseEdges.map((edge) => edge.to))
  const roots = bases.filter((agent) => !targets.has(agent.key)).map((agent) => agent.key)
  const nodes = new Map<string, StagePoint>()
  const columns = withInstances(columnsOf(bases, baseEdges, roots), instances)

  if (roots.length === 1 && agents.length > 1) {
    place(columns, nodes, 0)
    return {
      core: null,
      nodes,
      links: valid.map((edge) => ({ ...edge, fromCore: false })),
    }
  }

  place(columns, nodes, 1)
  const coreTargets = roots.flatMap((key) => [key, ...(instances.get(key) ?? [])])
  return {
    core: { x: columnX(0, columns.length + 1), y: rowY(0, 1) },
    nodes,
    links: [
      ...coreTargets.map((key) => ({ from: 'core', to: key, fromCore: true })),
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

export interface StageCurve {
  d: string
  points: StagePoint[]
}

const CURVE_PULL = 0.55
const CURVE_SAMPLES = 24

function bezier(a: number, b: number, c: number, d: number, t: number): number {
  const u = 1 - t
  return u * u * u * a + 3 * u * u * t * b + 3 * u * t * t * c + t * t * t * d
}

export function curveBetween(from: StagePoint, to: StagePoint): StageCurve {
  const dx = to.x - from.x
  const dy = to.y - from.y
  const horizontal = Math.abs(dx) >= Math.abs(dy)
  const c1 = horizontal
    ? { x: from.x + dx * CURVE_PULL, y: from.y }
    : { x: from.x, y: from.y + dy * CURVE_PULL }
  const c2 = horizontal
    ? { x: to.x - dx * CURVE_PULL, y: to.y }
    : { x: to.x, y: to.y - dy * CURVE_PULL }
  const points = Array.from({ length: CURVE_SAMPLES + 1 }, (_, index) => {
    const t = index / CURVE_SAMPLES
    return {
      x: bezier(from.x, c1.x, c2.x, to.x, t),
      y: bezier(from.y, c1.y, c2.y, to.y, t),
    }
  })
  const n = (value: number) => Math.round(value * 100) / 100
  return {
    d: `M ${n(from.x)} ${n(from.y)} C ${n(c1.x)} ${n(c1.y)}, ${n(c2.x)} ${n(c2.y)}, ${n(to.x)} ${n(to.y)}`,
    points,
  }
}

export interface WorldBounds {
  minX: number
  minY: number
  maxX: number
  maxY: number
}

export interface WorldLayout extends StageLayout {
  bounds: WorldBounds
  fromCanvas: boolean
}

export const CANVAS_SCALE = 0.55
const CORE_GAP = 230
export const INSTANCE_GAP_Y = 125
const SAME_COLUMN_X = Math.round(NODE_SIZE.agent.width * CANVAS_SCALE)

function boundsOf(points: StagePoint[]): WorldBounds {
  const xs = points.map((point) => point.x)
  const ys = points.map((point) => point.y)
  return {
    minX: Math.min(...xs),
    minY: Math.min(...ys),
    maxX: Math.max(...xs),
    maxY: Math.max(...ys),
  }
}

function canvasNodes(groups: StageGroups): Map<string, StagePoint> {
  const original = new Map<string, StagePoint>()
  for (const agent of groups.bases) {
    const position = agent.position ?? { x: 0, y: 0 }
    original.set(agent.key, {
      x: Math.round((position.x + NODE_SIZE.agent.width / 2) * CANVAS_SCALE),
      y: Math.round((position.y + NODE_SIZE.agent.height / 2) * CANVAS_SCALE),
    })
  }
  const shift = new Map<string, number>()
  for (const [baseKey, keys] of groups.instances) {
    const anchor = original.get(baseKey)
    if (anchor === undefined) continue
    for (const [key, point] of original) {
      if (key === baseKey || point.y <= anchor.y) continue
      if (Math.abs(point.x - anchor.x) >= SAME_COLUMN_X) continue
      shift.set(key, (shift.get(key) ?? 0) + keys.length * INSTANCE_GAP_Y)
    }
  }
  const nodes = new Map<string, StagePoint>()
  for (const [key, point] of original) {
    nodes.set(key, { x: point.x, y: point.y + (shift.get(key) ?? 0) })
  }
  for (const [baseKey, keys] of groups.instances) {
    const anchor = nodes.get(baseKey)
    if (anchor === undefined) continue
    keys.forEach((key, index) => {
      nodes.set(key, { x: anchor.x, y: anchor.y + (index + 1) * INSTANCE_GAP_Y })
    })
  }
  return nodes
}

export function worldLayout(agents: LiveAgent[], edges: LiveEdge[]): WorldLayout {
  const base = stageLayout(agents, edges)
  const groups = stageGroups(agents)
  const fromCanvas =
    groups.bases.length > 0 && groups.bases.every((agent) => agent.position !== null)
  if (!fromCanvas) {
    const points = [...base.nodes.values(), ...(base.core === null ? [] : [base.core])]
    const bounds =
      points.length === 0 ? { minX: 0, minY: 0, maxX: STAGE_W, maxY: STAGE_H } : boundsOf(points)
    return { ...base, bounds, fromCanvas }
  }
  const nodes = canvasNodes(groups)
  const rootPoints = base.links
    .filter((link) => link.fromCore)
    .map((link) => nodes.get(link.to))
    .filter((point): point is StagePoint => point !== undefined)
  const core =
    base.core === null || rootPoints.length === 0
      ? null
      : {
          x: Math.min(...rootPoints.map((point) => point.x)) - CORE_GAP,
          y: Math.round(
            rootPoints.reduce((total, point) => total + point.y, 0) / rootPoints.length,
          ),
        }
  const links = core === null ? base.links.filter((link) => !link.fromCore) : base.links
  const bounds = boundsOf([...nodes.values(), ...(core === null ? [] : [core])])
  return { core, nodes, links, bounds, fromCanvas }
}

export interface Camera {
  x: number
  y: number
  scale: number
}

export const CAMERA_LIMITS = { minScale: 0.3, maxScale: 1.25, padX: 120, padY: 110 } as const

export function cameraFor(
  focus: StagePoint[],
  bounds: WorldBounds,
  viewport: { width: number; height: number },
): Camera {
  const area = focus.length === 0 ? bounds : boundsOf(focus)
  const width = area.maxX - area.minX + CAMERA_LIMITS.padX * 2
  const height = area.maxY - area.minY + CAMERA_LIMITS.padY * 2
  const scale = Math.min(
    CAMERA_LIMITS.maxScale,
    Math.max(
      CAMERA_LIMITS.minScale,
      Math.min(viewport.width / Math.max(1, width), viewport.height / Math.max(1, height)),
    ),
  )
  const centerX = (area.minX + area.maxX) / 2
  const centerY = (area.minY + area.maxY) / 2
  return {
    x: Math.round(viewport.width / 2 - centerX * scale),
    y: Math.round(viewport.height / 2 - centerY * scale),
    scale: Math.round(scale * 1000) / 1000,
  }
}
