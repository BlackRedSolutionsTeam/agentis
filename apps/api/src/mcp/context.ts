import type { McpTokenScope } from '../db/schema'
import type { Logger } from '../logger'
import type { WorkflowService } from '../workflows/service'

export interface McpPrincipal {
  userId: string
  tokenId: string
  tokenName: string
  scope: McpTokenScope
}

export interface McpContext {
  principal: McpPrincipal
  clientName: string
  workflows: WorkflowService
  logger: Logger
}

export type ToolAccess = 'read' | 'write'
