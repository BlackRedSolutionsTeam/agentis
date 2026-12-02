import { Hono } from 'hono'
import type { AppEnv } from '../http/context'
import type { ClientIpResolver } from '../security/clientIp'
import { limitBy } from '../security/guards'
import type { RateLimiter } from '../security/rateLimit'
import type { McpDownloadService } from './service'

const DOWNLOAD_RULE = { window: 60, max: 60 }

export interface DownloadRouteDeps {
  service: McpDownloadService
  limiter: RateLimiter
  clientIp: ClientIpResolver
}

export function mcpDownloadRoutes(deps: DownloadRouteDeps): Hono<AppEnv> {
  const app = new Hono<AppEnv>()

  app.get(
    '/:secret',
    limitBy(deps.limiter, 'mcp-download', DOWNLOAD_RULE, (context) => deps.clientIp(context)),
    async (context) => {
      const archive = await deps.service.consume(context.req.param('secret'))
      return context.body(archive.body.slice().buffer, 200, {
        'Content-Type': 'application/x-tar',
        'Content-Disposition': `attachment; filename="${archive.fileName}"`,
        'Content-Length': String(archive.body.length),
      })
    },
  )

  return app
}
