import { describe, expect, it } from 'vitest'
import { avatarGradient, hashText, initialsOf } from './avatarColors'

describe('avatar', () => {
  it('o gradiente é estável por e-mail e ignora a caixa', () => {
    expect(avatarGradient('Ana@Exemplo.com')).toBe(avatarGradient('ana@exemplo.com'))
    expect(avatarGradient('ana@exemplo.com')).toMatch(
      /^linear-gradient\(135deg, #[0-9a-f]{6}, #[0-9a-f]{6}\)$/,
    )
  })

  it('as duas cores do gradiente são diferentes', () => {
    for (const seed of ['a', 'b', 'c', 'dd@x.com', 'zz@y.org', 'qualquer']) {
      const [first, second] = avatarGradient(seed).match(/#[0-9a-f]{6}/g) ?? []
      expect(first).not.toBe(second)
    }
  })

  it('hash é determinístico', () => {
    expect(hashText('x')).toBe(hashText('x'))
    expect(hashText('x')).not.toBe(hashText('y'))
  })

  it('iniciais usam até duas letras', () => {
    expect(initialsOf('Vagner Araújo', 'v@x.com')).toBe('VA')
    expect(initialsOf('Ana Maria de Souza', 'a@x.com')).toBe('AS')
    expect(initialsOf('Madonna', 'm@x.com')).toBe('MA')
    expect(initialsOf('  ', 'z@x.com')).toBe('Z')
  })
})
