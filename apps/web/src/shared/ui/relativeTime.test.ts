import { describe, expect, it } from 'vitest'
import { relativeTime } from './relativeTime'

const NOW = Date.parse('2026-11-30T12:00:00.000Z')

describe('relativeTime', () => {
  it.each([
    ['2026-11-30T11:59:50.000Z', 'agora'],
    ['2026-11-30T11:59:01.000Z', 'agora'],
    ['2026-11-30T11:59:00.000Z', 'há 1 min'],
    ['2026-11-30T11:57:00.000Z', 'há 3 min'],
    ['2026-11-30T09:00:00.000Z', 'há 3 h'],
    ['2026-11-29T12:00:00.000Z', 'há 1 dia'],
    ['2026-11-20T12:00:00.000Z', 'há 10 dias'],
    ['2026-08-30T12:00:00.000Z', 'há 3 meses'],
    ['2024-11-30T12:00:00.000Z', 'há 2 anos'],
  ])('%s vira %s', (iso, expected) => {
    expect(relativeTime(iso, NOW)).toBe(expected)
  })

  it('devolve vazio para data inválida', () => {
    expect(relativeTime('ontem', NOW)).toBe('')
  })
})
