export interface AuthErrorLike {
  code?: string | undefined
  message?: string | undefined
  status?: number | undefined
}

export type AuthContext =
  'sign-in' | 'sign-up' | 'reset' | 'verify' | 'password' | 'account' | 'social' | 'generic'

export type AuthFailureKind =
  | 'credentials'
  | 'unverified'
  | 'exists'
  | 'token'
  | 'rate-limit'
  | 'network'
  | 'weak-password'
  | 'last-method'
  | 'captcha'
  | 'other'

export interface AuthFailure {
  kind: AuthFailureKind
  message: string
}

const CREDENTIALS: AuthFailure = { kind: 'credentials', message: 'E-mail ou senha incorretos.' }
const UNVERIFIED: AuthFailure = { kind: 'unverified', message: 'Confirme seu e-mail para entrar.' }

const CAPTCHA: AuthFailure = {
  kind: 'captcha',
  message: 'Não deu para confirmar que você é humano. Tente de novo.',
}

const BY_CODE: Record<string, AuthFailure> = {
  VERIFICATION_FAILED: CAPTCHA,
  MISSING_RESPONSE: CAPTCHA,
  INVALID_EMAIL_OR_PASSWORD: CREDENTIALS,
  INVALID_PASSWORD: { kind: 'credentials', message: 'A senha atual não confere.' },
  EMAIL_NOT_VERIFIED: UNVERIFIED,
  USER_ALREADY_EXISTS: { kind: 'exists', message: 'Este e-mail já tem conta.' },
  USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: { kind: 'exists', message: 'Este e-mail já tem conta.' },
  INVALID_TOKEN: { kind: 'token', message: 'Link expirado ou já usado.' },
  TOKEN_EXPIRED: { kind: 'token', message: 'Link expirado ou já usado.' },
  PASSWORD_TOO_SHORT: { kind: 'weak-password', message: 'A senha é curta demais.' },
  PASSWORD_TOO_LONG: { kind: 'weak-password', message: 'A senha é longa demais.' },
  PASSWORD_COMPROMISED: {
    kind: 'weak-password',
    message: 'Essa senha apareceu em vazamentos. Escolha outra.',
  },
  FAILED_TO_UNLINK_LAST_ACCOUNT: {
    kind: 'last-method',
    message: 'Defina uma senha antes de desconectar o último método de login.',
  },
  SESSION_EXPIRED: { kind: 'other', message: 'Sua sessão expirou. Entre de novo.' },
}

const SOCIAL_FAILURE = 'Não foi possível entrar com o provedor. Tente de novo ou use e-mail.'

export function describeAuthError(
  error: AuthErrorLike | null | undefined,
  context: AuthContext = 'generic',
): AuthFailure {
  if (error === null || error === undefined) {
    return { kind: 'other', message: 'Algo deu errado. Tente de novo.' }
  }
  if (error.status === 429) {
    return { kind: 'rate-limit', message: 'Muitas tentativas. Aguarde um pouco.' }
  }
  if (error.status === 0 || error.status === undefined) {
    if (error.code === undefined) {
      return { kind: 'network', message: 'Sem conexão com o servidor.' }
    }
  }
  const known = error.code === undefined ? undefined : BY_CODE[error.code]
  if (known !== undefined) return known
  if (context === 'social') return { kind: 'other', message: SOCIAL_FAILURE }
  if (error.status === 401 && context === 'sign-in') return CREDENTIALS
  if (error.status === 403 && context === 'sign-in') return UNVERIFIED
  return { kind: 'other', message: 'Algo deu errado. Tente de novo.' }
}

export function describeProviderError(raw: string | null, provider: string | null): string | null {
  if (raw === null) return null
  const name = provider === 'github' ? 'GitHub' : provider === 'google' ? 'Google' : 'o provedor'
  return `Não foi possível entrar com ${name}. Tente de novo ou use e-mail.`
}
