import { describe, expect, it } from 'vitest'
import { placeDropMenu, type DropPlacementInput } from './dropMenuPlacement'

const BASE: DropPlacementInput = {
  point: { x: 400, y: 300 },
  ghost: { width: 150, height: 80 },
  ghostOnLeft: false,
  menu: { width: 248, height: 130 },
  root: { width: 1200, height: 800 },
  margin: 8,
  gap: 10,
}

function overlaps(result: { left: number; top: number }, input: DropPlacementInput): boolean {
  const ghostLeft = input.ghostOnLeft ? input.point.x - input.ghost.width : input.point.x
  const ghostTop = input.point.y - input.ghost.height / 2
  return (
    result.left < ghostLeft + input.ghost.width &&
    result.left + input.menu.width > ghostLeft &&
    result.top < ghostTop + input.ghost.height &&
    result.top + input.menu.height > ghostTop
  )
}

describe('posição do menu ao soltar a linha', () => {
  it('fica abaixo do fantasma, alinhado à borda inicial, sem cobri-lo', () => {
    const result = placeDropMenu(BASE)
    expect(result.placement).toBe('below')
    expect(result.left).toBe(400)
    expect(result.top).toBe(300 + 40 + 10)
    expect(overlaps(result, BASE)).toBe(false)
  })

  it('com o fantasma à esquerda do ponto, alinha a borda direita do menu à dele', () => {
    const input = { ...BASE, ghostOnLeft: true }
    const result = placeDropMenu(input)
    expect(result.left).toBe(400 - 248)
    expect(overlaps(result, input)).toBe(false)
  })

  it('perto do fundo da tela, vira para cima do fantasma', () => {
    const input = { ...BASE, point: { x: 400, y: 740 } }
    const result = placeDropMenu(input)
    expect(result.placement).toBe('above')
    expect(result.top + BASE.menu.height).toBeLessThan(740 - 40)
    expect(overlaps(result, input)).toBe(false)
  })

  it('perto da borda direita, o menu entra na tela', () => {
    const result = placeDropMenu({ ...BASE, point: { x: 1150, y: 300 } })
    expect(result.left + BASE.menu.width).toBeLessThanOrEqual(1200 - 8)
  })

  it('perto da borda esquerda com o fantasma à esquerda, respeita a margem', () => {
    const result = placeDropMenu({ ...BASE, ghostOnLeft: true, point: { x: 100, y: 300 } })
    expect(result.left).toBe(8)
  })
})
