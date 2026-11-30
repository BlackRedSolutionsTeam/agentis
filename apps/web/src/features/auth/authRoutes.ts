export const AUTH_PATHS = {
  login: '/entrar',
  signUp: '/cadastro',
  forgot: '/esqueci-senha',
  reset: '/redefinir-senha',
  verify: '/verificar-email',
} as const

const DEPTH: Record<string, number> = {
  [AUTH_PATHS.login]: 0,
  [AUTH_PATHS.signUp]: 1,
  [AUTH_PATHS.forgot]: 1,
  [AUTH_PATHS.verify]: 2,
  [AUTH_PATHS.reset]: 2,
}

export function authDepth(pathname: string): number {
  return DEPTH[pathname] ?? 0
}

export function authDirection(from: string, to: string): 1 | -1 {
  return authDepth(to) >= authDepth(from) ? 1 : -1
}

export function loginUrl(next?: string | null): string {
  return next === undefined || next === null || next === '' || next === '/app'
    ? AUTH_PATHS.login
    : `${AUTH_PATHS.login}?next=${encodeURIComponent(next)}`
}
