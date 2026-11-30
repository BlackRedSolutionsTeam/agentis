import { apiJson, apiRequest } from './http'
import {
  mcpTokenCreatedSchema,
  mcpTokenListSchema,
  type McpToken,
  type McpTokenCreated,
  type TokenScope,
  type TokenValidity,
} from './contract'

export interface NewTokenInput {
  name: string
  scope: TokenScope
  expiresInDays: TokenValidity
}

export const mcpTokensApi = {
  list: async (): Promise<McpToken[]> => {
    const result = await apiJson('/api/mcp-tokens', mcpTokenListSchema)
    return result.items
  },

  create: (input: NewTokenInput): Promise<McpTokenCreated> =>
    apiJson('/api/mcp-tokens', mcpTokenCreatedSchema, { method: 'POST', json: input }),

  revoke: async (id: string): Promise<void> => {
    await apiRequest(`/api/mcp-tokens/${encodeURIComponent(id)}`, { method: 'DELETE' })
  },
}
