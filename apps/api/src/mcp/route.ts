import { createMcpHandler } from '@modelcontextprotocol/server'
import { Hono, type Context } from 'hono'
import type { AppEnv } from '../http/context'
import type { LiveHub } from '../live/hub'
import type { Logger } from '../logger'
import { allowedMcpHosts, allowedWebOrigins, type Env } from '../env'
import { mcpBearerAuth } from '../mcp-tokens/bearer'
import type { McpTokenService } from '../mcp-tokens/service'
import type { McpDownloadService } from '../mcp-downloads/service'
import type { McpUploadService } from '../mcp-uploads/service'
import { sizeLimit } from '../security/guards'
import type { ProjectService } from '../projects/service'
import type { RateLimiter } from '../security/rateLimit'
import type { WorkflowService } from '../workflows/service'
import { clientNameFromUserAgent } from './clientName'
import type { McpContext } from './context'
import { createAgentisMcpServer } from './server'
import { PROJECT_HEADER, resolveProjectScope } from './skills/projectScope'

export const MCP_MAX_BODY_BYTES = 5 * 1024 * 1024

export interface McpRouteDeps {
  env: Env
  logger: Logger
  limiter: RateLimiter
  mcpTokens: McpTokenService
  mcpUploads: McpUploadService
  mcpDownloads: McpDownloadService
  workflows: WorkflowService
  projects: ProjectService
  live: LiveHub
}

export function mcpRoutes(deps: McpRouteDeps): Hono<AppEnv> {
  const app = new Hono<AppEnv>()

  app.use(
    '*',
    sizeLimit(MCP_MAX_BODY_BYTES),
    mcpBearerAuth({
      service: deps.mcpTokens,
      limiter: deps.limiter,
      webOrigins: allowedWebOrigins(deps.env),
      allowedHosts: allowedMcpHosts(deps.env),
      requireVerifiedEmail: deps.env.REQUIRE_EMAIL_VERIFICATION,
    }),
  )

  app.all('/', async (context: Context<AppEnv>) => {
    const { userId, tokenId, tokenName, scope } = context.var.mcp
    const mcpContext: McpContext = {
      principal: { userId, tokenId, tokenName, scope },
      project: await resolveProjectScope(deps.projects, userId, context.req.header(PROJECT_HEADER)),
      clientName: clientNameFromUserAgent(context.req.header('user-agent')),
      workflows: deps.workflows,
      projects: deps.projects,
      live: deps.live,
      uploads: deps.mcpUploads,
      uploadBaseUrl: new URL('uploads/', deps.env.MCP_PUBLIC_URL.replace(/\/+$/, '')).href,
      downloads: deps.mcpDownloads,
      downloadBaseUrl: new URL('downloads/', deps.env.MCP_PUBLIC_URL.replace(/\/+$/, '')).href,
      logger: deps.logger,
    }
    const handler = createMcpHandler(() => createAgentisMcpServer(mcpContext), {
      maxRequestBodySize: MCP_MAX_BODY_BYTES,
      onerror: (error) => {
        deps.logger.warn('Erro no transporte MCP', { name: error.name })
      },
    })
    return handler.fetch(context.req.raw)
  })

  return app
}
