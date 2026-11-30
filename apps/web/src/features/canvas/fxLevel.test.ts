import { describe, expect, it } from 'vitest'
import { cometBudgetPerEdge, nextFxLevel, resolveFxLevel, zoomBandOf } from './fxLevel'

describe('nextFxLevel', () => {
  it('escolhe o nível pela contagem de arestas', () => {
    expect(nextFxLevel(0, null)).toBe('high')
    expect(nextFxLevel(40, null)).toBe('high')
    expect(nextFxLevel(41, null)).toBe('medium')
    expect(nextFxLevel(120, null)).toBe('medium')
    expect(nextFxLevel(121, null)).toBe('low')
  })

  it('aplica histerese de 10% para não alternar na fronteira', () => {
    expect(nextFxLevel(43, 'high')).toBe('high')
    expect(nextFxLevel(45, 'high')).toBe('medium')
    expect(nextFxLevel(38, 'medium')).toBe('medium')
    expect(nextFxLevel(35, 'medium')).toBe('high')
    expect(nextFxLevel(130, 'medium')).toBe('medium')
    expect(nextFxLevel(110, 'low')).toBe('low')
    expect(nextFxLevel(100, 'low')).toBe('medium')
  })
})

describe('resolveFxLevel', () => {
  it('movimento reduzido sempre desliga a energia', () => {
    expect(resolveFxLevel(true, 'high', 'high', 'near')).toBe('off')
  })

  it('usa a escolha do usuário ou o nível automático', () => {
    expect(resolveFxLevel(false, 'low', 'high', 'near')).toBe('low')
    expect(resolveFxLevel(false, 'auto', 'medium', 'near')).toBe('medium')
  })
})

describe('zoomBandOf', () => {
  it('separa perto, longe e muito longe pelo zoom', () => {
    expect(zoomBandOf(1)).toBe('near')
    expect(zoomBandOf(0.5)).toBe('near')
    expect(zoomBandOf(0.48)).toBe('far')
    expect(zoomBandOf(0.35)).toBe('far')
    expect(zoomBandOf(0.3)).toBe('farthest')
  })
})

describe('resolveFxLevel com zoom baixo', () => {
  it('abaixo de 0,5 de zoom a energia vira baixa mesmo com a escolha alta', () => {
    expect(resolveFxLevel(false, 'high', 'high', 'far')).toBe('low')
    expect(resolveFxLevel(false, 'auto', 'high', 'far')).toBe('low')
  })

  it('abaixo de 0,35 de zoom a energia desliga', () => {
    expect(resolveFxLevel(false, 'high', 'high', 'farthest')).toBe('off')
  })
})

describe('cometBudgetPerEdge', () => {
  it('divide o orçamento de 120 cometas entre as arestas visíveis', () => {
    expect(cometBudgetPerEdge(0)).toBe(120)
    expect(cometBudgetPerEdge(30)).toBe(4)
    expect(cometBudgetPerEdge(60)).toBe(2)
    expect(cometBudgetPerEdge(120)).toBe(1)
  })

  it('acima de 120 arestas visíveis não sobra cometa', () => {
    expect(cometBudgetPerEdge(121)).toBe(0)
    expect(cometBudgetPerEdge(151)).toBe(0)
  })
})
