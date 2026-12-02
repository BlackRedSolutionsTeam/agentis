import { createCommunityService, type CommunityService } from './community/service'
import type { Database } from './db/client'
import type { Env } from './env'
import { createLiveDemo, type LiveDemo } from './live/demo'
import { createLiveHub, type LiveHub } from './live/hub'
import type { Logger } from './logger'
import type { Mailer } from './mail/mailer'
import { createMcpTokenService, type McpTokenService } from './mcp-tokens/service'
import { createMcpDownloadService, type McpDownloadService } from './mcp-downloads/service'
import { createMcpUploadService, type McpUploadService } from './mcp-uploads/service'
import { createProjectService, type ProjectService } from './projects/service'
import {
  allowAllRateLimiter,
  createPostgresRateLimiter,
  type RateLimiter,
} from './security/rateLimit'
import { createClientIpResolver, type ClientIpResolver } from './security/clientIp'
import { createWorkflowEvents, type WorkflowEvents } from './workflows/events'
import { createWorkflowService, type WorkflowService } from './workflows/service'

export interface AppDeps {
  env: Env
  db: Database
  logger: Logger
  mailer: Mailer
  rateLimitEnabled: boolean
  clientIp?: ClientIpResolver
  events?: WorkflowEvents
  live?: LiveHub
}

export interface Services {
  env: Env
  db: Database
  logger: Logger
  mailer: Mailer
  events: WorkflowEvents
  live: LiveHub
  liveDemo: LiveDemo
  limiter: RateLimiter
  authLimiter: RateLimiter | null
  clientIp: ClientIpResolver
  workflows: WorkflowService
  projects: ProjectService
  community: CommunityService
  mcpTokens: McpTokenService
  mcpUploads: McpUploadService
  mcpDownloads: McpDownloadService
}

export function createServices(deps: AppDeps): Services {
  const events = deps.events ?? createWorkflowEvents()
  const authLimiter = deps.rateLimitEnabled ? createPostgresRateLimiter(deps.db) : null
  const workflows = createWorkflowService({ db: deps.db, events })
  const live = deps.live ?? createLiveHub()
  return {
    env: deps.env,
    db: deps.db,
    logger: deps.logger,
    mailer: deps.mailer,
    events,
    live,
    liveDemo: createLiveDemo(live),
    limiter: authLimiter ?? allowAllRateLimiter,
    authLimiter,
    clientIp: deps.clientIp ?? createClientIpResolver(deps.env),
    workflows,
    projects: createProjectService({ db: deps.db }),
    community: createCommunityService({ db: deps.db, workflows }),
    mcpTokens: createMcpTokenService(deps.db),
    mcpUploads: createMcpUploadService({ db: deps.db, workflows }),
    mcpDownloads: createMcpDownloadService({ db: deps.db, workflows }),
  }
}
