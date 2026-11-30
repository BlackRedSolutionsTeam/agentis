import { and, count, desc, eq, gt, isNull, or, lt, sql } from 'drizzle-orm'
import type { Database } from '../db/client'
import { mcpTokens, users, type McpTokenScope } from '../db/schema'
import {
  API_LIMITS,
  type CreateMcpTokenBody,
  type McpTokenCreated,
  type McpTokenItem,
} from '../contract'
import { ProblemError, notFound } from '../http/problem'
import { generateToken, hashToken } from './tokenFormat'

const LAST_USED_INTERVAL_SECONDS = 60
const CLIENT_NAME_MAX = 100

export interface VerifiedToken {
  userId: string
  scope: McpTokenScope
  tokenId: string
  tokenName: string
  expiresAt: Date
}

type TokenRow = typeof mcpTokens.$inferSelect

function activeTokens(userId: string) {
  return and(
    eq(mcpTokens.userId, userId),
    isNull(mcpTokens.revokedAt),
    gt(mcpTokens.expiresAt, sql`now()`),
  )
}

function toItem(row: TokenRow): McpTokenItem {
  return {
    id: row.id,
    name: row.name,
    prefix: row.tokenPrefix,
    scope: row.scope,
    createdAt: row.createdAt.toISOString(),
    expiresAt: row.expiresAt.toISOString(),
    lastUsedAt: row.lastUsedAt?.toISOString() ?? null,
    lastUsedClient: row.lastUsedClient,
  }
}

export function createMcpTokenService(db: Database) {
  return {
    async list(userId: string): Promise<McpTokenItem[]> {
      const rows = await db
        .select()
        .from(mcpTokens)
        .where(activeTokens(userId))
        .orderBy(desc(mcpTokens.createdAt), desc(mcpTokens.id))
      return rows.map(toItem)
    },

    async create(userId: string, input: CreateMcpTokenBody): Promise<McpTokenCreated> {
      const generated = generateToken()
      const row = await db.transaction(async (tx) => {
        await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`mcp-tokens:${userId}`}))`)
        const [active] = await tx
          .select({ total: count() })
          .from(mcpTokens)
          .where(activeTokens(userId))
        if ((active?.total ?? 0) >= API_LIMITS.activeMcpTokensPerUser) {
          throw new ProblemError(
            'token_limit',
            `Você já tem ${API_LIMITS.activeMcpTokensPerUser} tokens ativos. Revogue algum para criar outro.`,
          )
        }
        const [inserted] = await tx
          .insert(mcpTokens)
          .values({
            userId,
            name: input.name,
            tokenHash: generated.hash,
            tokenPrefix: generated.prefix,
            scope: input.scope,
            expiresAt: sql`now() + make_interval(days => ${input.expiresInDays})`,
          })
          .returning()
        if (inserted === undefined) throw new Error('Falha ao gravar o token.')
        return inserted
      })
      return { token: generated.token, item: toItem(row) }
    },

    async revoke(userId: string, id: string): Promise<void> {
      const rows = await db
        .update(mcpTokens)
        .set({ revokedAt: sql`now()` })
        .where(and(eq(mcpTokens.id, id), eq(mcpTokens.userId, userId), isNull(mcpTokens.revokedAt)))
        .returning({ id: mcpTokens.id })
      if (rows.length === 0) throw notFound('Token não encontrado.')
    },

    async revokeAll(userId: string): Promise<void> {
      await db
        .update(mcpTokens)
        .set({ revokedAt: sql`now()` })
        .where(and(eq(mcpTokens.userId, userId), isNull(mcpTokens.revokedAt)))
    },

    async verifyToken(
      raw: string,
      options: { requireVerifiedEmail: boolean },
    ): Promise<VerifiedToken | null> {
      const [row] = await db
        .select({
          id: mcpTokens.id,
          userId: mcpTokens.userId,
          name: mcpTokens.name,
          scope: mcpTokens.scope,
          expiresAt: mcpTokens.expiresAt,
          emailVerified: users.emailVerified,
        })
        .from(mcpTokens)
        .innerJoin(users, eq(users.id, mcpTokens.userId))
        .where(
          and(
            eq(mcpTokens.tokenHash, hashToken(raw)),
            isNull(mcpTokens.revokedAt),
            gt(mcpTokens.expiresAt, sql`now()`),
          ),
        )
      if (row === undefined) return null
      if (options.requireVerifiedEmail && !row.emailVerified) return null
      return {
        userId: row.userId,
        scope: row.scope,
        tokenId: row.id,
        tokenName: row.name,
        expiresAt: row.expiresAt,
      }
    },

    async recordUse(tokenId: string, clientName: string | undefined): Promise<void> {
      await db
        .update(mcpTokens)
        .set({
          lastUsedAt: sql`now()`,
          lastUsedClient: clientName === undefined ? null : clientName.slice(0, CLIENT_NAME_MAX),
        })
        .where(
          and(
            eq(mcpTokens.id, tokenId),
            or(
              isNull(mcpTokens.lastUsedAt),
              lt(
                mcpTokens.lastUsedAt,
                sql`now() - make_interval(secs => ${LAST_USED_INTERVAL_SECONDS})`,
              ),
            ),
          ),
        )
    },
  }
}

export type McpTokenService = ReturnType<typeof createMcpTokenService>
