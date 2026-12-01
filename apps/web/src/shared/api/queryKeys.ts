import type { ListParams } from './workflowsApi'

export const queryKeys = {
  config: ['config'] as const,
  workflows: ['workflows'] as const,
  workflowList: (params: ListParams) => ['workflows', 'list', params] as const,
  projects: ['projects'] as const,
  mcpTokens: ['mcp-tokens'] as const,
  accounts: ['auth', 'accounts'] as const,
  sessions: ['auth', 'sessions'] as const,
}
