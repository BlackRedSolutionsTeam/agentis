import { describe, expect, it } from 'vitest'
import { validateTokenName } from './tokenRules'
import { expiryInfo, lastUsedInfo, maskedPrefix, validityLabel } from './tokenStatus'

const NOW = Date.parse('2026-11-30T12:00:00.000Z')
const DAY = 24 * 60 * 60 * 1000

describe('validade do token', () => {
  it('mostra os dias restantes', () => {
    expect(expiryInfo(new Date(NOW + 12 * DAY).toISOString(), NOW)).toEqual({
      tone: 'ok',
      label: 'Expira em 12 dias',
    })
  })

  it('avisa quando faltam menos de 7 dias', () => {
    expect(expiryInfo(new Date(NOW + 3 * DAY).toISOString(), NOW).tone).toBe('soon')
    expect(expiryInfo(new Date(NOW + 7 * DAY).toISOString(), NOW).tone).toBe('ok')
  })

  it('marca expirado e expira hoje', () => {
    expect(expiryInfo(new Date(NOW - 1000).toISOString(), NOW)).toEqual({
      tone: 'expired',
      label: 'Expirado',
    })
    expect(expiryInfo(new Date(NOW + 3600_000).toISOString(), NOW).label).toBe('Expira hoje')
  })
})

describe('último uso', () => {
  it('nunca usado', () => {
    expect(lastUsedInfo({ lastUsedAt: null }, NOW)).toEqual({ label: 'Nunca usado', recent: false })
  })

  it('uso recente tem o ponto verde', () => {
    expect(lastUsedInfo({ lastUsedAt: new Date(NOW - 3 * 60_000).toISOString() }, NOW)).toEqual({
      label: 'Há 3 min',
      recent: true,
    })
  })

  it('uso antigo em horas e dias', () => {
    expect(lastUsedInfo({ lastUsedAt: new Date(NOW - 5 * 3600_000).toISOString() }, NOW)).toEqual({
      label: 'Há 5 h',
      recent: false,
    })
    expect(lastUsedInfo({ lastUsedAt: new Date(NOW - 3 * DAY).toISOString() }, NOW).label).toBe(
      'Há 3 dias',
    )
  })
})

describe('textos do token', () => {
  it('prefixo mascarado e validade', () => {
    expect(maskedPrefix('agt_k3F9')).toBe('agt_k3F9…')
    expect(validityLabel(30)).toBe('30 dias')
    expect(validityLabel(365)).toBe('1 ano')
  })

  it('valida o nome', () => {
    expect(validateTokenName('  ')).toBe('Dê um nome ao token.')
    expect(validateTokenName('x'.repeat(61))).toBe('Use até 60 caracteres.')
    expect(validateTokenName('Claude Code')).toBeNull()
  })
})
