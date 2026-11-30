import type { Position } from '../types'

export interface Size {
  width: number
  height: number
}

export const NODE_SIZE = {
  agent: { width: 248, height: 138 },
  skill: { width: 248, height: 56 },
} as const satisfies Record<string, Size>

export interface Occupied {
  position: Position
  size: Size
}

const GRID = 12
const MARGIN = 24
const RING_STEP = 48
const MAX_RINGS = 14
const DIRECTIONS: readonly (readonly [number, number])[] = [
  [1, 0],
  [0, 1],
  [-1, 0],
  [0, -1],
  [1, 1],
  [-1, 1],
  [-1, -1],
  [1, -1],
]

function snap(value: number): number {
  return Math.round(value / GRID) * GRID
}

function overlaps(position: Position, size: Size, other: Occupied): boolean {
  return (
    position.x < other.position.x + other.size.width + MARGIN &&
    position.x + size.width + MARGIN > other.position.x &&
    position.y < other.position.y + other.size.height + MARGIN &&
    position.y + size.height + MARGIN > other.position.y
  )
}

export function findFreePosition(
  center: Position,
  size: Size,
  occupied: readonly Occupied[],
): Position {
  const start = { x: snap(center.x - size.width / 2), y: snap(center.y - size.height / 2) }
  const free = (candidate: Position): boolean =>
    !occupied.some((other) => overlaps(candidate, size, other))
  if (free(start)) return start
  for (let ring = 1; ring <= MAX_RINGS; ring += 1) {
    for (const [dx, dy] of DIRECTIONS) {
      const candidate = {
        x: snap(start.x + dx * ring * RING_STEP),
        y: snap(start.y + dy * ring * RING_STEP),
      }
      if (free(candidate)) return candidate
    }
  }
  return start
}
