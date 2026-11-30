import type { MiddlewareHandler } from 'hono'
import type { AppEnv } from '../http/context'
import { ProblemError } from '../http/problem'
import { limitBy } from '../security/guards'
import type { RateLimiter } from '../security/rateLimit'
import type { McpTokenScope } from '../db/schema'
import type { McpTokenService } from './service'
import { clientNameFromUserAgent } from '../mcp/clientName'
import { readBearer } from './tokenFormat'

export const MCP_CALLS_PER_MINUTE_PER_TOKEN = 120
export const MCP_CALLS_PER_MINUTE_PER_USER = 300

export interface BearerDeps {
  service: McpTokenService
  limiter: RateLimiter
  webOrigins: string[]
  allowedHosts: string[]
  requireVerifiedEmail: boolean
}

const CHALLENGE = { 'www-authenticate': 'Bearer realm="agentis"' }

function unauthorized(detail: string): ProblemError {
  return new ProblemError('unauthorized', detail, { headers: CHALLENGE })
}

export function mcpBearerAuth(deps: BearerDeps): MiddlewareHandler<AppEnv> {
  const perToken = limitBy(
    deps.limiter,
    'mcp-token',
    { window: 60, max: MCP_CALLS_PER_MINUTE_PER_TOKEN },
    (context) => context.var.mcp.tokenId,
  )
  const perUser = limitBy(
    deps.limiter,
    'mcp-user',
    { window: 60, max: MCP_CALLS_PER_MINUTE_PER_USER },
    (context) => context.var.mcp.userId,
  )

  return async (context, next) => {
    const url = new URL(context.req.url)
    if (deps.allowedHosts.length > 0 && !deps.allowedHosts.includes(url.host)) {
      throw new ProblemError('forbidden_origin', 'Host não permitido.')
    }
    const origin = context.req.header('origin')
    if (origin !== undefined && !deps.webOrigins.includes(origin)) {
      throw new ProblemError('forbidden_origin', 'Origem não permitida.')
    }
    if (url.searchParams.has('token') || url.searchParams.has('access_token')) {
      throw unauthorized('Envie o token no cabeçalho Authorization, nunca na URL.')
    }
    const raw = readBearer(context.req.header('authorization'))
    if (raw === null) throw unauthorized('Informe um token válido em Authorization: Bearer.')
    const verified = await deps.service.verifyToken(raw, {
      requireVerifiedEmail: deps.requireVerifiedEmail,
    })
    if (verified === null) throw unauthorized('Token inválido, revogado ou vencido.')
    context.set('mcp', verified)
    await perToken(context, async () => {
      await perUser(context, async () => {
        await deps.service.recordUse(
          verified.tokenId,
          clientNameFromUserAgent(context.req.header('user-agent')),
        )
        await next()
      })
    })
  }
}

export function requireScope(context: { var: AppEnv['Variables'] }, scope: McpTokenScope): void {
  if (scope === 'write' && context.var.mcp.scope !== 'write') {
    throw new ProblemError(
      'insufficient_scope',
      'Este token é somente leitura. Crie um token de leitura e escrita em Conta > Conectar IA.',
    )
  }
}
