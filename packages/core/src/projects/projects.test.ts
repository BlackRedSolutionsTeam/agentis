import { describe, expect, it } from 'vitest'
import { AGENT_COLORS } from '../types'
import {
  nextColor,
  positionAfter,
  projectNameKey,
  respacePositions,
  validateProjectName,
  type ProjectSlot,
} from '.'

describe('validateProjectName', () => {
  it('apara e aceita de 1 a 80 caracteres', () => {
    expect(validateProjectName('  Cliente Acme  ')).toEqual({ ok: true, value: 'Cliente Acme' })
    expect(validateProjectName('a'.repeat(80)).ok).toBe(true)
  })

  it('recusa nome vazio ou só com espaços', () => {
    const result = validateProjectName('   ')
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.error).toMatchObject({ code: 'name-invalid', field: 'name' })
  })

  it('recusa 81 caracteres', () => {
    expect(validateProjectName('a'.repeat(81)).ok).toBe(false)
  })
})

describe('projectNameKey', () => {
  it('ignora acentos, caixa e espaços nas pontas', () => {
    expect(projectNameKey(' Ação Rápida ')).toBe(projectNameKey('acao rapida'))
    expect(projectNameKey('CLIENTE Ç')).toBe('cliente c')
  })

  it('distingue nomes diferentes', () => {
    expect(projectNameKey('Acme')).not.toBe(projectNameKey('Acme 2'))
  })
})

describe('nextColor', () => {
  it('começa pela primeira cor da paleta', () => {
    expect(nextColor([])).toBe(AGENT_COLORS[0])
  })

  it('escolhe a cor menos usada, na ordem da paleta em caso de empate', () => {
    expect(nextColor(['red'])).toBe('blue')
    expect(nextColor([...AGENT_COLORS, 'red', 'blue'])).toBe('green')
  })

  it('ignora cores fora da paleta', () => {
    expect(nextColor(['magenta', 'red'])).toBe('blue')
  })
})

describe('positionAfter', () => {
  const slots: ProjectSlot[] = [
    { id: 'a', position: 1 },
    { id: 'b', position: 2 },
    { id: 'c', position: 3 },
  ]

  it('lista vazia começa em 1', () => {
    expect(positionAfter([], null)).toEqual({ ok: true, value: 1 })
  })

  it('no início fica antes do primeiro', () => {
    expect(positionAfter(slots, null)).toEqual({ ok: true, value: 0 })
  })

  it('no meio fica na média dos vizinhos', () => {
    expect(positionAfter(slots, 'a')).toEqual({ ok: true, value: 1.5 })
  })

  it('no fim fica depois do último', () => {
    expect(positionAfter(slots, 'c')).toEqual({ ok: true, value: 4 })
  })

  it('anterior desconhecido responde not-found', () => {
    const result = positionAfter(slots, 'x')
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.error.code).toBe('not-found')
    expect(positionAfter([], 'x').ok).toBe(false)
  })

  it('vizinhos colados avisam que é preciso reespaçar', () => {
    const tight: ProjectSlot[] = [
      { id: 'a', position: 1 },
      { id: 'b', position: 1 + Number.EPSILON },
    ]
    const result = positionAfter(tight, 'a')
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.error.code).toBe('position-exhausted')
  })

  it('aguenta muitas inserções no mesmo lugar antes de esgotar', () => {
    let list: ProjectSlot[] = [
      { id: 'a', position: 1 },
      { id: 'b', position: 2 },
    ]
    for (let index = 0; index < 40; index += 1) {
      const result = positionAfter(list, 'a')
      expect(result.ok).toBe(true)
      if (!result.ok) return
      list = [list[0] as ProjectSlot, { id: `n${index}`, position: result.value }, ...list.slice(1)]
    }
  })
})

describe('respacePositions', () => {
  it('numera de 1 em 1 na ordem dada', () => {
    expect(respacePositions(['x', 'y'])).toEqual([
      { id: 'x', position: 1 },
      { id: 'y', position: 2 },
    ])
  })
})
