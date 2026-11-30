import type { MiddlewareHandler } from 'hono'
import type { AppEnv, SessionUser } from '../http/context'
import { ProblemError } from '../http/problem'
import type { Auth } from './auth'

export type UserResolver = (headers: Headers) => Promise<SessionUser | null>

export function createUserResolver(auth: Auth): UserResolver {
  return async (headers) => {
    const session = await auth.api.getSession({ headers })
    if (session === null) return null
    const { id, name, email, emailVerified } = session.user
    return { id, name, email, emailVerified }
  }
}

export function requireUser(resolve: UserResolver): MiddlewareHandler<AppEnv> {
  return async (context, next) => {
    const user = await resolve(context.req.raw.headers)
    if (user === null) throw new ProblemError('unauthorized', 'Entre na sua conta para continuar.')
    context.set('user', user)
    await next()
  }
}
