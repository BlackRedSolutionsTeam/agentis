import { Hono } from 'hono'
import { createMcpTokenBody, idParam } from '../contract'
import type { AppEnv } from '../http/context'
import { parseInput, readJsonBody } from '../http/validate'
import { limitBy } from '../security/guards'
import type { RateLimiter } from '../security/rateLimit'
import type { McpTokenService } from './service'

const CREATE_RULE = { window: 3600, max: 10 }

export function mcpTokenRoutes(deps: {
  service: McpTokenService
  limiter: RateLimiter
}): Hono<AppEnv> {
  const app = new Hono<AppEnv>()

  app.get('/', async (context) => {
    const items = await deps.service.list(context.var.user.id)
    return context.json({ items })
  })

  app.post(
    '/',
    limitBy(deps.limiter, 'mcp-token-create', CREATE_RULE, (context) => context.var.user.id),
    async (context) => {
      const body = parseInput(createMcpTokenBody, await readJsonBody(context.req.raw))
      const created = await deps.service.create(context.var.user.id, body)
      context.header('cache-control', 'no-store')
      return context.json(created, 201)
    },
  )

  app.delete('/:id', async (context) => {
    await deps.service.revoke(
      context.var.user.id,
      parseInput(idParam, { id: context.req.param('id') }).id,
    )
    return context.body(null, 204)
  })

  return app
}
