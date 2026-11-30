import { describe, expect, it } from 'vitest'
import { layoutThumbnail } from './thumbLayout'

describe('layoutThumbnail', () => {
  it('devolve nulo sem nós', () => {
    expect(layoutThumbnail({ nodes: [], edges: [] })).toBeNull()
  })

  it('deriva o papel pelas delegações', () => {
    const layout = layoutThumbnail({
      nodes: [
        { x: 0, y: 0, kind: 'agent' },
        { x: 300, y: 0, kind: 'agent' },
        { x: 600, y: 0, kind: 'agent' },
        { x: 600, y: 300, kind: 'skill' },
        { x: 0, y: 500, kind: 'agent' },
      ],
      edges: [
        { from: 0, to: 1, kind: 'delegation' },
        { from: 1, to: 2, kind: 'delegation' },
        { from: 2, to: 3, kind: 'skill' },
      ],
    })
    expect(layout?.rects.map((rect) => rect.role)).toEqual([
      'orchestrator',
      'subagent',
      'subagent',
      'skill',
      'agent',
    ])
  })

  it('o viewBox cobre todos os nós com margem de 10%', () => {
    const layout = layoutThumbnail({
      nodes: [
        { x: 100, y: 100, kind: 'agent' },
        { x: 700, y: 500, kind: 'skill' },
      ],
      edges: [{ from: 0, to: 1, kind: 'skill' }],
    })
    if (layout === null) throw new Error('layout ausente')
    const { viewBox, rects } = layout
    for (const rect of rects) {
      expect(rect.x).toBeGreaterThanOrEqual(viewBox.x)
      expect(rect.y).toBeGreaterThanOrEqual(viewBox.y)
      expect(rect.x + rect.w).toBeLessThanOrEqual(viewBox.x + viewBox.w)
      expect(rect.y + rect.h).toBeLessThanOrEqual(viewBox.y + viewBox.h)
    }
    const width = Math.max(...rects.map((rect) => rect.x + rect.w)) - 100
    expect(viewBox.w).toBeCloseTo(width * 1.2, 5)
  })

  it('liga a saída do agente à entrada do destino e ignora índices inválidos', () => {
    const layout = layoutThumbnail({
      nodes: [
        { x: 0, y: 0, kind: 'agent' },
        { x: 400, y: 200, kind: 'skill' },
      ],
      edges: [
        { from: 0, to: 1, kind: 'skill' },
        { from: 0, to: 9, kind: 'skill' },
      ],
    })
    expect(layout?.paths).toHaveLength(1)
    expect(layout?.paths[0]?.d.startsWith('M 76.0')).toBe(true)
  })

  it('reduz os nós quando há muitos', () => {
    const many = layoutThumbnail({
      nodes: Array.from({ length: 48 }, (_, index) => ({
        x: index * 20,
        y: 0,
        kind: 'agent' as const,
      })),
      edges: [],
    })
    expect(many?.rects[0]?.w).toBeLessThan(76)
  })
})
