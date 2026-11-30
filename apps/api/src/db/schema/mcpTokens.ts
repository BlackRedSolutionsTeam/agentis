import { sql } from 'drizzle-orm'
import { check, index, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core'
import { users } from './auth'

export const MCP_TOKEN_SCOPES = ['read', 'write'] as const
export type McpTokenScope = (typeof MCP_TOKEN_SCOPES)[number]

export const mcpTokens = pgTable(
  'mcp_tokens',
  {
    id: uuid('id')
      .primaryKey()
      .default(sql`uuidv7()`),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    tokenHash: text('token_hash').notNull().unique(),
    tokenPrefix: text('token_prefix').notNull(),
    scope: text('scope').$type<McpTokenScope>().notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    lastUsedAt: timestamp('last_used_at', { withTimezone: true }),
    lastUsedClient: text('last_used_client'),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    check('mcp_tokens_name_length', sql`char_length(${table.name}) between 1 and 80`),
    check('mcp_tokens_scope', sql`${table.scope} in ('read', 'write')`),
    check(
      'mcp_tokens_client_length',
      sql`${table.lastUsedClient} is null or char_length(${table.lastUsedClient}) <= 100`,
    ),
    index('mcp_tokens_user_created_idx').on(table.userId, table.createdAt.desc()),
  ],
)
