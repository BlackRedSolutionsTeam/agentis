import { Hono } from 'hono'
import type { AppEnv } from '../http/context'
import { clientNameFromUserAgent } from '../mcp/clientName'
import type { ClientIpResolver } from '../security/clientIp'
import { limitBy, sizeLimit } from '../security/guards'
import type { RateLimiter } from '../security/rateLimit'
import { UPLOAD_LIMITS, decodeUploadBody, type McpUploadService } from './service'

const UPLOAD_RULE = { window: 60, max: 60 }

export interface UploadRouteDeps {
  service: McpUploadService
  limiter: RateLimiter
  clientIp: ClientIpResolver
}

export function mcpUploadRoutes(deps: UploadRouteDeps): Hono<AppEnv> {
  const app = new Hono<AppEnv>()

  app.put(
    '/:secret',
    limitBy(deps.limiter, 'mcp-upload', UPLOAD_RULE, (context) => deps.clientIp(context)),
    sizeLimit(UPLOAD_LIMITS.bodyBytes),
    async (context) => {
      const content = decodeUploadBody(await context.req.arrayBuffer())
      const done = await deps.service.consume(
        context.req.param('secret'),
        content,
        clientNameFromUserAgent(context.req.header('user-agent')),
      )
      return context.json(done)
    },
  )

  return app
}
