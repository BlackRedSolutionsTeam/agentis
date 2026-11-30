import { describe, expect, it } from 'vitest'
import { pickInitialView, savedViewIsUsable, type PlacedNode } from './initialView'

const SCREEN = { width: 1440, height: 900 }
const NODES: PlacedNode[] = [
  { x: 0, y: 0, kind: 'agent' },
  { x: 400, y: 0, kind: 'skill' },
  { x: 400, y: 200, kind: 'skill' },
]

describe('vista inicial do canvas', () => {
  it('usa a vista salva quando algum nó aparece nela', () => {
    const saved = { x: 100, y: 100, zoom: 1 }
    expect(pickInitialView(NODES, saved, SCREEN)).toEqual(saved)
  })

  it('descarta a vista salva quando nenhum nó cai na área visível', () => {
    expect(pickInitialView(NODES, { x: -5000, y: -5000, zoom: 1 }, SCREEN)).toBeNull()
  })

  it('descarta zoom abaixo de 0,3 quando o grafo cabe na tela com zoom maior', () => {
    const tiny = { x: -190, y: 303, zoom: 0.2975 }
    expect(savedViewIsUsable(NODES, { x: 10, y: 10, zoom: 0.2975 }, SCREEN)).toBe(false)
    expect(pickInitialView(NODES, tiny, SCREEN)).toBeNull()
  })

  it('aceita zoom baixo quando o grafo é grande demais para caber com zoom maior', () => {
    const huge: PlacedNode[] = [
      { x: 0, y: 0, kind: 'agent' },
      { x: 9000, y: 5000, kind: 'agent' },
    ]
    expect(pickInitialView(huge, { x: 20, y: 20, zoom: 0.2 }, SCREEN)).not.toBeNull()
  })

  it('sem vista salva ou sem nós, pede o ajuste automático', () => {
    expect(pickInitialView(NODES, null, SCREEN)).toBeNull()
    expect(pickInitialView([], { x: 0, y: 0, zoom: 1 }, SCREEN)).toBeNull()
  })
})
