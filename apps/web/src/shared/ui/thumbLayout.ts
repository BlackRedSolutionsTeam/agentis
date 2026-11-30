import type { Thumbnail } from '@/shared/api/contract'

export type ThumbRole = 'orchestrator' | 'subagent' | 'agent' | 'skill'

export interface ThumbRect {
  x: number
  y: number
  w: number
  h: number
  role: ThumbRole
}

export interface ThumbPath {
  d: string
  kind: 'skill' | 'delegation'
  x2: number
  y2: number
  angle: number
}

export interface ThumbLayout {
  viewBox: { x: number; y: number; w: number; h: number }
  rects: ThumbRect[]
  paths: ThumbPath[]
}

const CURVE = 0.32
const MARGIN = 0.1

function sizeFor(count: number): { agentW: number; skillW: number } {
  const scale = count <= 12 ? 1 : Math.max(0.45, Math.sqrt(12 / count))
  return { agentW: 76 * scale, skillW: 54 * scale }
}

function rolesOf(thumbnail: Thumbnail): ThumbRole[] {
  const delegates = new Set<number>()
  const delegated = new Set<number>()
  for (const edge of thumbnail.edges) {
    if (edge.kind !== 'delegation') continue
    delegates.add(edge.from)
    delegated.add(edge.to)
  }
  return thumbnail.nodes.map((node, index) => {
    if (node.kind === 'skill') return 'skill'
    if (delegated.has(index)) return 'subagent'
    return delegates.has(index) ? 'orchestrator' : 'agent'
  })
}

export function layoutThumbnail(thumbnail: Thumbnail): ThumbLayout | null {
  if (thumbnail.nodes.length === 0) return null
  const { agentW, skillW } = sizeFor(thumbnail.nodes.length)
  const roles = rolesOf(thumbnail)
  const rects = thumbnail.nodes.map((node, index): ThumbRect => {
    const w = node.kind === 'agent' ? agentW : skillW
    return { x: node.x, y: node.y, w, h: w * 0.52, role: roles[index] ?? 'agent' }
  })

  const minX = Math.min(...rects.map((rect) => rect.x))
  const minY = Math.min(...rects.map((rect) => rect.y))
  const maxX = Math.max(...rects.map((rect) => rect.x + rect.w))
  const maxY = Math.max(...rects.map((rect) => rect.y + rect.h))
  const width = Math.max(maxX - minX, 1)
  const height = Math.max(maxY - minY, 1)
  const viewBox = {
    x: minX - width * MARGIN,
    y: minY - height * MARGIN,
    w: width * (1 + 2 * MARGIN),
    h: height * (1 + 2 * MARGIN),
  }

  const paths: ThumbPath[] = []
  for (const edge of thumbnail.edges) {
    const from = rects[edge.from]
    const to = rects[edge.to]
    if (from === undefined || to === undefined) continue
    const x1 = from.x + from.w
    const y1 = from.y + from.h / 2
    const x2 = to.x
    const y2 = to.y + to.h / 2
    const reach = Math.max(Math.abs(x2 - x1) * CURVE, 12)
    paths.push({
      d: `M ${x1.toFixed(1)} ${y1.toFixed(1)} C ${(x1 + reach).toFixed(1)} ${y1.toFixed(1)}, ${(x2 - reach).toFixed(1)} ${y2.toFixed(1)}, ${x2.toFixed(1)} ${y2.toFixed(1)}`,
      kind: edge.kind,
      x2,
      y2,
      angle: (Math.atan2(y2 - y1, Math.max(x2 - x1, 1) + reach) * 180) / Math.PI,
    })
  }
  return { viewBox, rects, paths }
}
