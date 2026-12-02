import type { CommunityListParams } from './communityApi'
import type { ListParams } from './workflowsApi'

export const queryKeys = {
  config: ['config'] as const,
  workflows: ['workflows'] as const,
  workflowList: (params: ListParams) => ['workflows', 'list', params] as const,
  projects: ['projects'] as const,
  community: ['community'] as const,
  communityList: (params: CommunityListParams) => ['community', 'list', params] as const,
  communityListing: (listingId: string) => ['community', 'listing', listingId] as const,
  communityStatus: (workflowId: string) => ['community', 'status', workflowId] as const,
  mcpTokens: ['mcp-tokens'] as const,
  accounts: ['auth', 'accounts'] as const,
  sessions: ['auth', 'sessions'] as const,
}
