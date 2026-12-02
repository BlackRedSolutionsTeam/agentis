export interface Box {
  left: number
  top: number
  right: number
  bottom: number
}

export interface SafeArea {
  width: number
  height: number
  insetLeft?: number
  insetRight: number
  insetBottom: number
  insetTop: number
  margin: number
}

export const INSPECTOR_GAP = 12
export const DOCK_INSET = 96
export const TOP_BAR_INSET = 56
export const LIBRARY_WIDTH = { open: 288, collapsed: 52 } as const

export function libraryInset(collapsed: boolean): number {
  return (collapsed ? LIBRARY_WIDTH.collapsed : LIBRARY_WIDTH.open) + INSPECTOR_GAP
}

export function inspectorInset(viewportWidth: number): number {
  return (viewportWidth >= 1100 ? 400 : 360) + INSPECTOR_GAP
}

const FIT_MARGIN = 48

export function fitPadding(collapsed: boolean): {
  top: `${number}px`
  right: `${number}px`
  bottom: `${number}px`
  left: `${number}px`
} {
  return {
    top: `${TOP_BAR_INSET + FIT_MARGIN}px`,
    right: `${FIT_MARGIN}px`,
    bottom: `${DOCK_INSET + FIT_MARGIN / 2}px`,
    left: `${libraryInset(collapsed) + FIT_MARGIN}px`,
  }
}

function shiftAxis(start: number, end: number, min: number, max: number): number {
  if (end - start > max - min) return min - start
  if (end > max) return max - end
  if (start < min) return min - start
  return 0
}

export function shiftToReveal(box: Box, area: SafeArea): { dx: number; dy: number } {
  return {
    dx: shiftAxis(
      box.left,
      box.right,
      (area.insetLeft ?? 0) + area.margin,
      area.width - area.insetRight - area.margin,
    ),
    dy: shiftAxis(
      box.top,
      box.bottom,
      area.insetTop + area.margin,
      area.height - area.insetBottom - area.margin,
    ),
  }
}
