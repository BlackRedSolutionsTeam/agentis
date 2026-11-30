import { NODE_SIZE } from '@agentis/core/layout'
import type { SavedViewport } from '@/shared/platform/storage/viewportMemory'

export interface PlacedNode {
  x: number
  y: number
  kind: 'agent' | 'skill'
}

export interface ScreenSize {
  width: number
  height: number
}

export const MIN_USEFUL_ZOOM = 0.3

interface Rect {
  left: number
  top: number
  right: number
  bottom: number
}

function rectOf(node: PlacedNode): Rect {
  const size = NODE_SIZE[node.kind]
  return { left: node.x, top: node.y, right: node.x + size.width, bottom: node.y + size.height }
}

function intersects(a: Rect, b: Rect): boolean {
  return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top
}

function boundsOf(rects: readonly Rect[]): Rect {
  return {
    left: Math.min(...rects.map((rect) => rect.left)),
    top: Math.min(...rects.map((rect) => rect.top)),
    right: Math.max(...rects.map((rect) => rect.right)),
    bottom: Math.max(...rects.map((rect) => rect.bottom)),
  }
}

export function savedViewIsUsable(
  nodes: readonly PlacedNode[],
  viewport: SavedViewport,
  screen: ScreenSize,
): boolean {
  if (nodes.length === 0) return true
  const rects = nodes.map(rectOf)
  const visible: Rect = {
    left: -viewport.x / viewport.zoom,
    top: -viewport.y / viewport.zoom,
    right: (screen.width - viewport.x) / viewport.zoom,
    bottom: (screen.height - viewport.y) / viewport.zoom,
  }
  if (!rects.some((rect) => intersects(rect, visible))) return false
  if (viewport.zoom >= MIN_USEFUL_ZOOM) return true
  const bounds = boundsOf(rects)
  const fitZoom = Math.min(
    screen.width / (bounds.right - bounds.left),
    screen.height / (bounds.bottom - bounds.top),
  )
  return fitZoom < MIN_USEFUL_ZOOM
}

export function pickInitialView(
  nodes: readonly PlacedNode[],
  saved: SavedViewport | null,
  screen: ScreenSize,
): SavedViewport | null {
  if (saved === null || nodes.length === 0) return null
  return savedViewIsUsable(nodes, saved, screen) ? saved : null
}
