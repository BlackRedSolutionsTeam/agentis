export interface Box {
  left: number
  top: number
  right: number
  bottom: number
}

export interface SafeArea {
  width: number
  height: number
  insetRight: number
  insetBottom: number
  insetTop: number
  margin: number
}

export const INSPECTOR_GAP = 12
export const DOCK_INSET = 96
export const TOP_BAR_INSET = 56

export function inspectorInset(viewportWidth: number): number {
  return (viewportWidth >= 1100 ? 400 : 360) + INSPECTOR_GAP
}

function shiftAxis(start: number, end: number, min: number, max: number): number {
  if (end - start > max - min) return min - start
  if (end > max) return max - end
  if (start < min) return min - start
  return 0
}

export function shiftToReveal(box: Box, area: SafeArea): { dx: number; dy: number } {
  return {
    dx: shiftAxis(box.left, box.right, area.margin, area.width - area.insetRight - area.margin),
    dy: shiftAxis(
      box.top,
      box.bottom,
      area.insetTop + area.margin,
      area.height - area.insetBottom - area.margin,
    ),
  }
}
