import { and, eq, lt, sql } from 'drizzle-orm'
import type { Database } from '../db/client'
import { sha256Hex } from './hash'
import { rateLimits } from '../db/schema'

export interface RateRule {
  window: number
  max: number
}

export interface RateDecision {
  allowed: boolean
  retryAfter: number | null
}

export interface RateLimiter {
  consume: (key: string, rule: RateRule) => Promise<RateDecision>
  peek: (key: string, rule: RateRule) => Promise<RateDecision>
}

export const allowAllRateLimiter: RateLimiter = {
  consume: () => Promise.resolve({ allowed: true, retryAfter: null }),
  peek: () => Promise.resolve({ allowed: true, retryAfter: null }),
}

export function createPostgresRateLimiter(db: Database): RateLimiter {
  return {
    peek: async (key, rule) => {
      const [row] = await db
        .select({
          count: rateLimits.count,
          retryAfter: sql<number>`ceil(extract(epoch from ${rateLimits.resetAt} - now()))::int`,
        })
        .from(rateLimits)
        .where(and(eq(rateLimits.key, key), sql`${rateLimits.resetAt} > now()`))
      if (row === undefined || row.count < rule.max) return { allowed: true, retryAfter: null }
      return { allowed: false, retryAfter: Math.max(1, row.retryAfter) }
    },
    consume: async (key, rule) => {
      const windowEnd = sql`now() + make_interval(secs => ${rule.window})`
      const expired = sql`${rateLimits.resetAt} <= now()`
      const [row] = await db
        .insert(rateLimits)
        .values({ key, count: 1, resetAt: windowEnd })
        .onConflictDoUpdate({
          target: rateLimits.key,
          set: {
            count: sql`case when ${expired} then 1 else ${rateLimits.count} + 1 end`,
            resetAt: sql`case when ${expired} then excluded.reset_at else ${rateLimits.resetAt} end`,
          },
        })
        .returning({
          count: rateLimits.count,
          retryAfter: sql<number>`ceil(extract(epoch from ${rateLimits.resetAt} - now()))::int`,
        })
      if (row === undefined) return { allowed: true, retryAfter: null }
      return row.count <= rule.max
        ? { allowed: true, retryAfter: null }
        : { allowed: false, retryAfter: Math.max(1, row.retryAfter) }
    },
  }
}

export async function purgeExpiredRateLimits(db: Database): Promise<void> {
  await db.delete(rateLimits).where(lt(rateLimits.resetAt, sql`now() - interval '1 hour'`))
}

export function emailKey(email: string): string {
  return sha256Hex(email.trim().toLowerCase())
}
