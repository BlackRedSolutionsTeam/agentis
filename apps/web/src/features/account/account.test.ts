import { describe, expect, it } from 'vitest'
import { sectionFrom } from './accountSections'
import { emailsMatch } from './emailMatch'
import { describeUserAgent, maskIp } from './sessionInfo'

describe('seções da conta', () => {
  it('sem parâmetro abre o perfil e valida o resto', () => {
    expect(sectionFrom(undefined)).toBe('perfil')
    expect(sectionFrom('ia')).toBe('ia')
    expect(sectionFrom('perigo')).toBe('perigo')
    expect(sectionFrom('inexistente')).toBeNull()
  })
})

describe('confirmação de exclusão', () => {
  it('compara o e-mail sem diferenciar maiúsculas', () => {
    expect(emailsMatch(' ANA@Exemplo.com ', 'ana@exemplo.com')).toBe(true)
    expect(emailsMatch('ana@exemplo.co', 'ana@exemplo.com')).toBe(false)
    expect(emailsMatch('', '')).toBe(false)
  })
})

describe('sessões', () => {
  it('descreve navegador e sistema', () => {
    expect(
      describeUserAgent(
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/130.0 Safari/537.36',
      ),
    ).toBe('Chrome em macOS')
    expect(describeUserAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0) Safari/604.1')).toBe(
      'Safari em iOS',
    )
    expect(describeUserAgent('Mozilla/5.0 Firefox/130.0 (X11; Linux x86_64)')).toBe(
      'Firefox em Linux',
    )
    expect(describeUserAgent(null)).toBe('Dispositivo desconhecido')
  })

  it('trunca o IP', () => {
    expect(maskIp('189.12.34.56')).toBe('189.12.•.•')
    expect(maskIp('2804:14c:1:2::3')).toBe('2804:14c:…')
    expect(maskIp(null)).toBe('IP oculto')
    expect(maskIp('')).toBe('IP oculto')
  })
})
