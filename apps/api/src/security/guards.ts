import { bodyLimit } from 'hono/body-limit'
import type { Context, MiddlewareHandler } from 'hono'
import type { AppEnv } from '../http/context'
import { ProblemError } from '../http/problem'
import type { RateLimiter, RateRule } from './rateLimit'

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])
const SAME_SITE_VALUES = new Set(['same-origin', 'none'])

function hasAllowedContentType(context: Context<AppEnv>): boolean {
  const contentType = context.req.header('content-type')
  if (contentType !== undefined) return contentType.toLowerCase().startsWith('application/json')
  return Number(context.req.header('content-length') ?? 0) === 0
}

export function mutationGuard(webOrigins: readonly string[]): MiddlewareHandler<AppEnv> {
  return async (context, next) => {
    if (SAFE_METHODS.has(context.req.method)) {
      await next()
      return
    }
    const origin = context.req.header('origin')
    const fetchSite = context.req.header('sec-fetch-site')
    const crossOrigin = origin !== undefined && !webOrigins.includes(origin)
    const crossSite = fetchSite !== undefined && !SAME_SITE_VALUES.has(fetchSite)
    if (crossOrigin || crossSite) {
      throw new ProblemError('forbidden_origin', 'Esta origem não pode alterar dados.')
    }
    if (!hasAllowedContentType(context)) {
      throw new ProblemError('unsupported_media_type', 'Envie o corpo como application/json.')
    }
    await next()
  }
}

function rejectLargeBody(): never {
  throw new ProblemError('document_too_large', 'O corpo da requisição passou do tamanho permitido.')
}

export function sizeLimitFor(
  pickMaxSize: (context: Context<AppEnv>) => number,
): MiddlewareHandler<AppEnv> {
  return async (context, next) =>
    bodyLimit({ maxSize: pickMaxSize(context), onError: rejectLargeBody })(context, next)
}

export function sizeLimit(maxSize: number): MiddlewareHandler<AppEnv> {
  return sizeLimitFor(() => maxSize)
}

export function limitBy(
  limiter: RateLimiter,
  name: string,
  rule: RateRule,
  keyOf: (context: Context<AppEnv>) => string,
): MiddlewareHandler<AppEnv> {
  return async (context, next) => {
    const decision = await limiter.consume(`${name}:${keyOf(context)}`, rule)
    if (!decision.allowed) throw rateLimited(decision.retryAfter)
    await next()
  }
}

export function rateLimited(retryAfter: number | null): ProblemError {
  return new ProblemError(
    'rate_limited',
    'Muitas requisições. Aguarde um instante e tente de novo.',
    {
      headers: { 'retry-after': String(retryAfter ?? 60) },
    },
  )
}
