import { describe, expect, it } from 'vitest'
import { describeAuthError, describeProviderError } from './authErrors'
import { authDepth, authDirection, loginUrl } from './authRoutes'
import { remainingSeconds } from './cooldown'

describe('describeAuthError', () => {
  it('credencial errada não diz qual campo errou', () => {
    expect(
      describeAuthError({ code: 'INVALID_EMAIL_OR_PASSWORD', status: 401 }, 'sign-in'),
    ).toEqual({
      kind: 'credentials',
      message: 'E-mail ou senha incorretos.',
    })
  })

  it('e-mail não verificado pede confirmação', () => {
    expect(describeAuthError({ code: 'EMAIL_NOT_VERIFIED', status: 403 }).kind).toBe('unverified')
    expect(describeAuthError({ status: 403 }, 'sign-in').kind).toBe('unverified')
  })

  it('captcha recusado ou ausente não vira e-mail não verificado', () => {
    expect(describeAuthError({ code: 'VERIFICATION_FAILED', status: 403 }, 'sign-in').kind).toBe(
      'captcha',
    )
    expect(describeAuthError({ code: 'MISSING_RESPONSE', status: 400 }, 'sign-up').kind).toBe(
      'captcha',
    )
  })

  it('limite de tentativas vem do status 429', () => {
    expect(describeAuthError({ status: 429 }).kind).toBe('rate-limit')
  })

  it('sem status nem código é falha de rede', () => {
    expect(describeAuthError({ message: 'Failed to fetch' }).kind).toBe('network')
    expect(describeAuthError({ status: 0 }).kind).toBe('network')
  })

  it('token inválido e senha fraca', () => {
    expect(describeAuthError({ code: 'INVALID_TOKEN', status: 400 }, 'reset').kind).toBe('token')
    expect(describeAuthError({ code: 'PASSWORD_COMPROMISED', status: 400 }).kind).toBe(
      'weak-password',
    )
  })

  it('último método de login não pode ser removido', () => {
    expect(describeAuthError({ code: 'FAILED_TO_UNLINK_LAST_ACCOUNT', status: 400 }).kind).toBe(
      'last-method',
    )
  })

  it('erro desconhecido vira mensagem genérica; social tem texto próprio', () => {
    expect(describeAuthError({ code: 'OUTRO', status: 500 }).message).toBe(
      'Algo deu errado. Tente de novo.',
    )
    expect(describeAuthError({ code: 'OUTRO', status: 500 }, 'social').message).toContain(
      'provedor',
    )
    expect(describeAuthError(null).kind).toBe('other')
  })

  it('mensagem do retorno do provedor cita o nome', () => {
    expect(describeProviderError('access_denied', 'github')).toContain('GitHub')
    expect(describeProviderError('x', null)).toContain('o provedor')
    expect(describeProviderError(null, 'google')).toBeNull()
  })
})

describe('rotas de entrada', () => {
  it('avança e volta pela ordem de profundidade', () => {
    expect(authDepth('/entrar')).toBe(0)
    expect(authDirection('/entrar', '/cadastro')).toBe(1)
    expect(authDirection('/cadastro', '/verificar-email')).toBe(1)
    expect(authDirection('/verificar-email', '/entrar')).toBe(-1)
    expect(authDirection('/redefinir-senha', '/esqueci-senha')).toBe(-1)
  })

  it('preserva o destino na URL de entrada', () => {
    expect(loginUrl('/app/w/1?x=2')).toBe('/entrar?next=%2Fapp%2Fw%2F1%3Fx%3D2')
    expect(loginUrl('/app')).toBe('/entrar')
    expect(loginUrl(null)).toBe('/entrar')
  })
})

describe('contagem de reenvio', () => {
  it('arredonda para cima e nunca fica negativa', () => {
    expect(remainingSeconds(null, 100)).toBe(0)
    expect(remainingSeconds(10_500, 10_000)).toBe(1)
    expect(remainingSeconds(70_000, 10_000)).toBe(60)
    expect(remainingSeconds(5_000, 10_000)).toBe(0)
  })
})
