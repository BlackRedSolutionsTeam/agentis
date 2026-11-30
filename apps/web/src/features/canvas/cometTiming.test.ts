import { describe, expect, it } from 'vitest'
import { cometBegin, dashDelay, edgePhase } from './cometTiming'

describe('edgePhase', () => {
  it('é estável e fica entre 0 e 1', () => {
    expect(edgePhase('abc')).toBe(edgePhase('abc'))
    for (const id of ['a', 'b', '0f9e5c3a-3b1a-4c1e-9a64-2d1f3d7a1c11', '']) {
      expect(edgePhase(id)).toBeGreaterThanOrEqual(0)
      expect(edgePhase(id)).toBeLessThan(1)
    }
  })

  it('arestas diferentes do mesmo agente não saem em fase', () => {
    const phases = new Set(
      Array.from({ length: 12 }, (_, n) => edgePhase(`link-${String(n)}-${String(n * 7919)}`)),
    )
    expect(phases.size).toBeGreaterThan(8)
  })
})

describe('cometBegin', () => {
  it('espalha os cometas da mesma aresta pelo ciclo e soma a defasagem da aresta', () => {
    const first = cometBegin('x', 0, 3, 3)
    const second = cometBegin('x', 1, 3, 3)
    expect(first - second).toBeCloseTo(1, 5)
    expect(first).toBeCloseTo(-(edgePhase('x') * 3), 5)
  })

  it('duas arestas com o mesmo ciclo começam em pontos diferentes', () => {
    expect(cometBegin('aresta-1', 0, 1, 2)).not.toBe(cometBegin('aresta-2', 0, 1, 2))
  })
})

describe('dashDelay', () => {
  it('fica entre -duração e 0', () => {
    const delay = dashDelay('abc', 0.6)
    expect(delay).toBeLessThanOrEqual(0)
    expect(delay).toBeGreaterThan(-0.6)
  })
})
