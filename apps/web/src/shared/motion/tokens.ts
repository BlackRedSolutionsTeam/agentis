export const DURATION = {
  fast: 0.12,
  base: 0.2,
  swap: 0.15,
  slow: 0.28,
  energyCreate: 0.52,
  energyDash: 0.6,
  shimmer: 1.4,
  aiPulse: 1.2,
  aiHighlight: 2.4,
  authHeight: 0.2,
} as const

export const EASE = {
  standard: [0.2, 0, 0, 1],
  exit: [0.4, 0, 1, 1],
} as const

export const SPRING = {
  node: { type: 'spring', stiffness: 380, damping: 30, mass: 0.8 },
  panel: { type: 'spring', stiffness: 420, damping: 44 },
  soft: { type: 'spring', stiffness: 260, damping: 26 },
  snappy: { type: 'spring', stiffness: 520, damping: 34 },
  morph: { type: 'spring', stiffness: 300, damping: 34 },
} as const

export const UNDO_WINDOW_MS = 8000

export const ENERGY = {
  speedPxPerS: 160,
  pulseMs: 600,
  fullDurationQuantum: 0.5,
  minCycleSeconds: 1.5,
  maxCycleSeconds: 5,
  maxVisibleCometBudget: 120,
  particlesMinZoom: 0.5,
} as const

export const STAGGER = {
  stepMs: 40,
  maxItems: 6,
  listStepMs: 30,
} as const
