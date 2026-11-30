import { describe, expect, it } from 'vitest'
import { ApiError } from '@/shared/api/http'
import { cloudStateOf, savedAgo } from './saveLabel'

describe('estado do chip de nuvem', () => {
  it('mapeia os estados do autosave', () => {
    expect(cloudStateOf({ status: 'idle', error: null, savedAt: null })).toBe('saved')
    expect(cloudStateOf({ status: 'saved', error: null, savedAt: 1 })).toBe('saved')
    expect(cloudStateOf({ status: 'pending', error: null, savedAt: null })).toBe('saving')
    expect(cloudStateOf({ status: 'saving', error: null, savedAt: null })).toBe('saving')
    expect(cloudStateOf({ status: 'conflict', error: new Error('x'), savedAt: null })).toBe(
      'conflict',
    )
  })

  it('diferencia erro de servidor de falta de conexão', () => {
    const network = new ApiError({ status: 0, code: 'network', message: 'x' })
    const server = new ApiError({ status: 500, code: 'internal', message: 'x' })
    expect(cloudStateOf({ status: 'error', error: network, savedAt: null })).toBe('offline')
    expect(cloudStateOf({ status: 'error', error: server, savedAt: null })).toBe('error')
    expect(cloudStateOf({ status: 'error', error: new Error('x'), savedAt: null })).toBe('error')
  })

  it('mostra há quanto tempo salvou', () => {
    expect(savedAgo(null, 1000)).toBe('Salvo na nuvem')
    expect(savedAgo(1000, 30_000)).toBe('Salvo na nuvem')
    expect(savedAgo(0, 120_000)).toBe('Salvo há 2 min')
    expect(savedAgo(0, 3 * 3600_000)).toBe('Salvo há 3 h')
  })
})
