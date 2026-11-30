export interface DropPlacementInput {
  point: { x: number; y: number }
  ghost: { width: number; height: number }
  ghostOnLeft: boolean
  menu: { width: number; height: number }
  root: { width: number; height: number }
  margin: number
  gap: number
}

export interface DropPlacement {
  left: number
  top: number
  placement: 'below' | 'above'
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), Math.max(min, max))
}

export function placeDropMenu(input: DropPlacementInput): DropPlacement {
  const { point, ghost, ghostOnLeft, menu, root, margin, gap } = input
  const ghostLeft = ghostOnLeft ? point.x - ghost.width : point.x
  const ghostTop = point.y - ghost.height / 2
  const ghostBottom = ghostTop + ghost.height
  const alignedLeft = ghostOnLeft ? ghostLeft + ghost.width - menu.width : ghostLeft
  const left = clamp(alignedLeft, margin, root.width - menu.width - margin)
  const roomBelow = root.height - margin - (ghostBottom + gap)
  const roomAbove = ghostTop - gap - margin
  const placement = roomBelow >= menu.height || roomBelow >= roomAbove ? 'below' : 'above'
  const wantedTop = placement === 'below' ? ghostBottom + gap : ghostTop - gap - menu.height
  return { left, top: clamp(wantedTop, margin, root.height - menu.height - margin), placement }
}
