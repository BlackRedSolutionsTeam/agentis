import { describe, expect, it } from 'vitest'
import { findFreePosition, NODE_SIZE } from './placement'

describe('findFreePosition', () => {
  it('centraliza o nó no ponto pedido, alinhado à grade de 12', () => {
    const position = findFreePosition({ x: 500, y: 300 }, NODE_SIZE.agent, [])
    expect(position).toEqual({ x: 372, y: 228 })
    expect(position.x % 12).toBe(0)
    expect(position.y % 12).toBe(0)
  })

  it('foge de um nó que já ocupa o lugar', () => {
    const first = findFreePosition({ x: 500, y: 300 }, NODE_SIZE.agent, [])
    const second = findFreePosition({ x: 500, y: 300 }, NODE_SIZE.agent, [
      { position: first, size: NODE_SIZE.agent },
    ])
    expect(second).not.toEqual(first)
    const apart =
      Math.abs(second.x - first.x) >= NODE_SIZE.agent.width ||
      Math.abs(second.y - first.y) >= NODE_SIZE.agent.height
    expect(apart).toBe(true)
  })
})
