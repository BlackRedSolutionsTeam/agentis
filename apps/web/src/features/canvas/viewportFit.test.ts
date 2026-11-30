import { describe, expect, it } from 'vitest'
import { inspectorInset, shiftToReveal, type SafeArea } from './viewportFit'

const AREA: SafeArea = {
  width: 1440,
  height: 900,
  insetRight: 412,
  insetBottom: 96,
  insetTop: 56,
  margin: 24,
}

describe('shiftToReveal', () => {
  it('não mexe no que já está na área útil', () => {
    expect(shiftToReveal({ left: 300, top: 200, right: 548, bottom: 312 }, AREA)).toEqual({
      dx: 0,
      dy: 0,
    })
  })

  it('puxa para a esquerda o que ficaria sob o inspetor', () => {
    const { dx, dy } = shiftToReveal({ left: 1100, top: 200, right: 1348, bottom: 312 }, AREA)
    expect(dx).toBe(1440 - 412 - 24 - 1348)
    expect(dy).toBe(0)
  })

  it('puxa para cima o que ficaria atrás do dock', () => {
    const { dx, dy } = shiftToReveal({ left: 300, top: 760, right: 548, bottom: 872 }, AREA)
    expect(dx).toBe(0)
    expect(dy).toBe(900 - 96 - 24 - 872)
  })

  it('puxa para dentro o que está fora pela esquerda ou por cima da barra', () => {
    expect(shiftToReveal({ left: -100, top: 10, right: 148, bottom: 122 }, AREA)).toEqual({
      dx: 124,
      dy: 70,
    })
  })

  it('alinha pela borda de início quando o nó não cabe na área útil', () => {
    const { dx } = shiftToReveal({ left: 100, top: 200, right: 1300, bottom: 300 }, AREA)
    expect(dx).toBe(24 - 100)
  })
})

describe('inspectorInset', () => {
  it('acompanha a largura do painel mais a folga', () => {
    expect(inspectorInset(1440)).toBe(412)
    expect(inspectorInset(1000)).toBe(372)
  })
})
