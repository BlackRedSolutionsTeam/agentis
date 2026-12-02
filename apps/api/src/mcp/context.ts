import type { McpTokenScope } from '../db/schema'
import type { LiveHub } from '../live/hub'
import type { Logger } from '../logger'
import type { McpDownloadService } from '../mcp-downloads/service'
import type { McpUploadService } from '../mcp-uploads/service'
import type { ProjectService } from '../projects/service'
import type { WorkflowService } from '../workflows/service'

export interface McpPrincipal {
  userId: string
  tokenId: string
  tokenName: string
  scope: McpTokenScope
}

export interface McpProjectScope {
  id: string
  name: string
}

export interface McpContext {
  principal: McpPrincipal
  project: McpProjectScope | null
  clientName: string
  workflows: WorkflowService
  projects: ProjectService
  live: LiveHub
  uploads: McpUploadService
  uploadBaseUrl: string
  downloads: McpDownloadService
  downloadBaseUrl: string
  logger: Logger
}

export type ToolAccess = 'read' | 'write'
