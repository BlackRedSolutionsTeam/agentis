import { describe, expect, it } from 'vitest'
import styles from '@/app/styles.css?raw'
import { quantize } from './quantize'
import { DURATION, EASE, ENERGY, SPRING, UNDO_WINDOW_MS } from './tokens'

function cssVar(name: string): string {
  const match = new RegExp(`--${name}:\\s*([^;]+);`).exec(styles)
  if (match?.[1] === undefined) throw new Error(`token --${name} ausente no CSS`)
  return match[1].trim()
}

describe('quantize', () => {
  it('arredonda em passos e respeita os limites', () => {
    expect(quantize(2.3, 0.5, 1.5, 5)).toBe(2.5)
    expect(quantize(0.2, 0.5, 1.5, 5)).toBe(1.5)
    expect(quantize(9, 0.5, 1.5, 5)).toBe(5)
  })
})

describe('tokens de movimento iguais no CSS e no TypeScript', () => {
  it('durações', () => {
    expect(cssVar('dur-fast')).toBe(`${DURATION.fast * 1000}ms`)
    expect(cssVar('dur')).toBe(`${DURATION.base * 1000}ms`)
    expect(cssVar('dur-slow')).toBe(`${DURATION.slow * 1000}ms`)
    expect(cssVar('dur-energy-create')).toBe(`${DURATION.energyCreate * 1000}ms`)
    expect(cssVar('energy-dash-dur')).toBe(`${DURATION.energyDash * 1000}ms`)
    expect(cssVar('dur-shimmer')).toBe(`${DURATION.shimmer * 1000}ms`)
    expect(cssVar('dur-ai-pulse')).toBe(`${DURATION.aiPulse * 1000}ms`)
    expect(cssVar('dur-ai-highlight')).toBe(`${DURATION.aiHighlight * 1000}ms`)
    expect(cssVar('dur-auth-height')).toBe(`${DURATION.authHeight * 1000}ms`)
  })

  it('mola do morph e janela de desfazer', () => {
    expect(SPRING.morph).toEqual({ type: 'spring', stiffness: 300, damping: 34 })
    expect(UNDO_WINDOW_MS).toBe(8000)
  })

  it('curvas', () => {
    expect(cssVar('ease')).toBe(`cubic-bezier(${EASE.standard.join(', ')})`)
    expect(cssVar('ease-exit')).toBe(`cubic-bezier(${EASE.exit.join(', ')})`)
  })

  it('velocidade da energia', () => {
    expect(cssVar('energy-speed')).toBe(`${ENERGY.speedPxPerS}px`)
  })
})
