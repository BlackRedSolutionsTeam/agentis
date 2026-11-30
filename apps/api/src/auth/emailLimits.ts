import type { Context, MiddlewareHandler } from 'hono'
import type { AppEnv } from '../http/context'
import { rateLimited } from '../security/guards'
import { emailKey, type RateLimiter, type RateRule } from '../security/rateLimit'
import { LOGIN_FAILURE_RULES, MAIL_REQUEST_RULES } from './policy'

type ClientIp = (context: Context) => string

interface EmailLimitDeps {
  limiter: RateLimiter
  clientIp: ClientIp
  readEmail: (request: Request) => Promise<string | null>
}

const GENERIC_MAIL_RESPONSES: ReadonlyMap<string, unknown> = new Map([
  [
    '/request-password-reset',
    {
      status: true,
      message: 'If this email exists in our system, check your email for the reset link',
    },
  ],
  ['/send-verification-email', { status: true }],
])

const FAILED_LOGIN_STATUSES = new Set([401, 403])

function keys(path: string, email: string, ip: string) {
  const hashed = emailKey(email)
  return {
    byEmail: `auth-email:${path}:${hashed}`,
    byEmailAndIp: `auth-email-ip:${path}:${hashed}:${ip}`,
  }
}

async function firstBlocked(
  limiter: RateLimiter,
  checks: readonly (readonly [string, RateRule])[],
): Promise<number | null> {
  for (const [key, rule] of checks) {
    const decision = await limiter.peek(key, rule)
    if (!decision.allowed) return decision.retryAfter ?? 60
  }
  return null
}

async function guardLogin(
  deps: EmailLimitDeps,
  context: Context<AppEnv>,
  email: string,
  next: () => Promise<void>,
): Promise<void> {
  const { limiter } = deps
  const path = '/sign-in/email'
  const { byEmail, byEmailAndIp } = keys(path, email, deps.clientIp(context))
  const blocked = await firstBlocked(limiter, [
    [byEmailAndIp, LOGIN_FAILURE_RULES.perEmailAndIp],
    [byEmail, LOGIN_FAILURE_RULES.perEmail],
  ])
  if (blocked !== null) throw rateLimited(blocked)
  await next()
  if (!FAILED_LOGIN_STATUSES.has(context.res.status)) return
  await limiter.consume(byEmailAndIp, LOGIN_FAILURE_RULES.perEmailAndIp)
  await limiter.consume(byEmail, LOGIN_FAILURE_RULES.perEmail)
}

async function guardMail(
  deps: EmailLimitDeps,
  context: Context<AppEnv>,
  path: string,
  email: string,
  next: () => Promise<void>,
): Promise<Response | void> {
  const { byEmail, byEmailAndIp } = keys(path, email, deps.clientIp(context))
  const perIp = await deps.limiter.consume(byEmailAndIp, MAIL_REQUEST_RULES.perEmailAndIp)
  if (!perIp.allowed) throw rateLimited(perIp.retryAfter)
  const global = await deps.limiter.consume(byEmail, MAIL_REQUEST_RULES.perEmail)
  const generic = GENERIC_MAIL_RESPONSES.get(path)
  if (!global.allowed && generic !== undefined) return context.json(generic)
  await next()
}

export function authEmailLimits(deps: EmailLimitDeps): MiddlewareHandler<AppEnv> {
  return async (context, next) => {
    if (context.req.method !== 'POST') return next()
    const path = context.req.path.replace(/^\/api\/auth/, '')
    const isLogin = path === '/sign-in/email'
    if (!isLogin && !GENERIC_MAIL_RESPONSES.has(path)) return next()
    const email = await deps.readEmail(context.req.raw)
    if (email === null) return next()
    if (isLogin) return guardLogin(deps, context, email, next)
    return guardMail(deps, context, path, email, next)
  }
}
