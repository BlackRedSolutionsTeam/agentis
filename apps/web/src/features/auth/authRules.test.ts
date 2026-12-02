import { describe, expect, it } from 'vitest'
import {
  nextPath,
  passwordRequirements,
  passwordStrength,
  validateConfirmation,
  validateCurrentPassword,
  validateEmail,
  validateName,
  validateNewPassword,
} from './authRules'

describe('e-mail e nome', () => {
  it('valida o e-mail', () => {
    expect(validateEmail('')).toBe('Informe seu e-mail.')
    expect(validateEmail('ana@')).toBe('Esse e-mail não parece válido.')
    expect(validateEmail('ana@exemplo.com')).toBeNull()
    expect(validateEmail('  ana@exemplo.com ')).toBeNull()
  })

  it('valida o nome', () => {
    expect(validateName(' ')).toBe('Informe seu nome.')
    expect(validateName('a'.repeat(81))).toBe('Use até 80 caracteres.')
    expect(validateName('Ana')).toBeNull()
  })
})

describe('senha', () => {
  it('segue a política do servidor', () => {
    expect(validateNewPassword('')).toBe('Crie uma senha.')
    expect(validateNewPassword('curta')).toBe('Use pelo menos 8 caracteres.')
    expect(validateNewPassword('x'.repeat(129))).toBe('Use até 128 caracteres.')
    expect(validateNewPassword('uma-senha-boa')).toBeNull()
    expect(validateNewPassword('abcdef', { minLength: 6, maxLength: 20 })).toBeNull()
  })

  it('exige a senha atual e a confirmação', () => {
    expect(validateCurrentPassword('')).toBe('Informe sua senha.')
    expect(validateCurrentPassword('x')).toBeNull()
    expect(validateConfirmation('abc', '')).toBe('Repita a senha.')
    expect(validateConfirmation('abc', 'abd')).toBe('As senhas não são iguais.')
    expect(validateConfirmation('abc', 'abc')).toBeNull()
  })

  it('a força cresce com tamanho e variedade', () => {
    expect(passwordStrength('')).toBe(0)
    expect(passwordStrength('abc')).toBeLessThanOrEqual(1)
    expect(passwordStrength('abcdefgh')).toBe(1)
    expect(passwordStrength('abcdefgh1234')).toBe(3)
    expect(passwordStrength('Abcdefgh1234!')).toBe(4)
  })

  it('lista os requisitos atendidos', () => {
    expect(passwordRequirements('abc').map((item) => item.met)).toEqual([false, false])
    expect(passwordRequirements('abcdefg1').map((item) => item.met)).toEqual([true, true])
  })
})

describe('nextPath', () => {
  it('só aceita destinos dentro do app', () => {
    expect(nextPath('/app/w/123')).toBe('/app/w/123')
    expect(nextPath('/app/comunidade/0193-abc')).toBe('/app/comunidade/0193-abc')
    expect(nextPath(null)).toBe('/app')
    expect(nextPath('https://mal.com')).toBe('/app')
    expect(nextPath('//mal.com')).toBe('/app')
    expect(nextPath('/entrar')).toBe('/app')
  })
})
