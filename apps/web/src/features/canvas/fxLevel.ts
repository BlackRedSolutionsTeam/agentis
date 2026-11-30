import { ENERGY, type EnergyPreference } from '@/shared/motion'

export type FxLevel = 'high' | 'medium' | 'low' | 'off'
export type AutoFxLevel = 'high' | 'medium' | 'low'
export type ZoomBand = 'near' | 'far' | 'farthest'

const FARTHEST_ZOOM = 0.35

const STAY: Record<AutoFxLevel, readonly [number, number]> = {
  high: [0, 44],
  medium: [36, 132],
  low: [108, Number.POSITIVE_INFINITY],
}

export function nextFxLevel(edgeCount: number, previous: AutoFxLevel | null): AutoFxLevel {
  if (previous !== null) {
    const [min, max] = STAY[previous]
    if (edgeCount >= min && edgeCount <= max) return previous
  }
  if (edgeCount <= 40) return 'high'
  if (edgeCount <= 120) return 'medium'
  return 'low'
}

export function zoomBandOf(zoom: number): ZoomBand {
  if (zoom >= ENERGY.particlesMinZoom) return 'near'
  return zoom >= FARTHEST_ZOOM ? 'far' : 'farthest'
}

export function resolveFxLevel(
  reducedMotion: boolean,
  preference: EnergyPreference,
  auto: AutoFxLevel,
  band: ZoomBand,
): FxLevel {
  if (reducedMotion || band === 'farthest') return 'off'
  if (band === 'far') return 'low'
  return preference === 'auto' ? auto : preference
}

export function cometBudgetPerEdge(visibleEdges: number): number {
  return Math.floor(ENERGY.maxVisibleCometBudget / Math.max(1, visibleEdges))
}

export const COMET_COUNT: Record<FxLevel, number> = { high: 3, medium: 1, low: 0, off: 0 }
