import type { McpTokenScope } from '../db/schema'

export interface SessionUser {
  id: string
  name: string
  email: string
  emailVerified: boolean
}

export interface McpAuth {
  userId: string
  tokenId: string
  tokenName: string
  scope: McpTokenScope
  expiresAt: Date
}

export interface AppEnv {
  Variables: {
    requestId: string
    user: SessionUser
    mcp: McpAuth
  }
}
