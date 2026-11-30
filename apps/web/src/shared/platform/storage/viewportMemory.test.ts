import { describe, expect, it } from 'vitest'
import { readSavedViewport, writeSavedViewport } from './viewportMemory'

function fakeStore(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial))
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, value)
    },
  }
}

describe('vista do canvas por aparelho', () => {
  it('grava e lê a vista de cada workflow separadamente', () => {
    const store = fakeStore()
    writeSavedViewport('a', { x: 1, y: 2, zoom: 0.8 }, store)
    writeSavedViewport('b', { x: 3, y: 4, zoom: 1.2 }, store)
    expect(readSavedViewport('a', store)).toEqual({ x: 1, y: 2, zoom: 0.8 })
    expect(readSavedViewport('b', store)).toEqual({ x: 3, y: 4, zoom: 1.2 })
  })

  it('ignora lixo, valor inválido e armazenamento que lança erro', () => {
    expect(readSavedViewport('a', fakeStore({ 'agentis:view:a': '{nada' }))).toBeNull()
    expect(
      readSavedViewport('a', fakeStore({ 'agentis:view:a': '{"x":1,"y":2,"zoom":0}' })),
    ).toBeNull()
    const broken = {
      getItem: () => {
        throw new Error('bloqueado')
      },
      setItem: () => {
        throw new Error('bloqueado')
      },
    }
    expect(readSavedViewport('a', broken)).toBeNull()
    expect(() => {
      writeSavedViewport('a', { x: 1, y: 1, zoom: 1 }, broken)
    }).not.toThrow()
  })
})
