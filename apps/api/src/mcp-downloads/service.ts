import { randomBytes } from 'node:crypto'
import { skillPackage, type SkillPackageTarget } from '@agentis/core/team-skill'
import { and, eq, exists, gt, isNull, lt, sql } from 'drizzle-orm'
import type { Database } from '../db/client'
import { mcpDownloads, mcpTokens } from '../db/schema'
import { ProblemError, notFound } from '../http/problem'
import { sha256Hex } from '../security/hash'
import type { WorkflowService } from '../workflows/service'
import { buildTar } from './tar'

export const DOWNLOAD_LIMITS = {
  ttlMinutes: 15,
  openPerToken: 50,
} as const

const SECRET_PREFIX = 'agd_'
const SECRET_PATTERN = /^agd_[A-Za-z0-9_-]{43}$/
const EXPIRED_MESSAGE =
  'Link de download inválido, vencido ou já usado. Peça outro com create_skill_download.'

export interface NewDownload {
  userId: string
  tokenId: string
  workflowId: string
  target: SkillPackageTarget
}

export interface CreatedDownload {
  secret: string
  expiresAt: string
}

export interface DownloadArchive {
  fileName: string
  body: Uint8Array
}

export function createMcpDownloadService(deps: { db: Database; workflows: WorkflowService }) {
  const { db, workflows } = deps

  return {
    async create(input: NewDownload): Promise<CreatedDownload> {
      await db
        .delete(mcpDownloads)
        .where(and(eq(mcpDownloads.userId, input.userId), lt(mcpDownloads.expiresAt, sql`now()`)))
      const open = await db.$count(
        mcpDownloads,
        and(eq(mcpDownloads.tokenId, input.tokenId), isNull(mcpDownloads.usedAt)),
      )
      if (open >= DOWNLOAD_LIMITS.openPerToken) {
        throw new ProblemError(
          'rate_limited',
          `Há ${DOWNLOAD_LIMITS.openPerToken} links de download abertos. Use-os ou espere ${DOWNLOAD_LIMITS.ttlMinutes} minutos.`,
        )
      }
      const secret = `${SECRET_PREFIX}${randomBytes(32).toString('base64url')}`
      const [row] = await db
        .insert(mcpDownloads)
        .values({
          userId: input.userId,
          tokenId: input.tokenId,
          workflowId: input.workflowId,
          skillId: 'skillId' in input.target ? input.target.skillId : null,
          agentId: 'agentId' in input.target ? input.target.agentId : null,
          secretHash: sha256Hex(secret),
          expiresAt: sql`now() + make_interval(mins => ${DOWNLOAD_LIMITS.ttlMinutes})`,
        })
        .returning({ expiresAt: mcpDownloads.expiresAt })
      if (row === undefined) throw new Error('Falha ao gravar o link de download.')
      return { secret, expiresAt: row.expiresAt.toISOString() }
    },

    async consume(secret: string): Promise<DownloadArchive> {
      if (!SECRET_PATTERN.test(secret)) throw notFound(EXPIRED_MESSAGE)
      const activeToken = db
        .select({ id: mcpTokens.id })
        .from(mcpTokens)
        .where(
          and(
            eq(mcpTokens.id, mcpDownloads.tokenId),
            isNull(mcpTokens.revokedAt),
            gt(mcpTokens.expiresAt, sql`now()`),
          ),
        )
      const [ticket] = await db
        .update(mcpDownloads)
        .set({ usedAt: sql`now()` })
        .where(
          and(
            eq(mcpDownloads.secretHash, sha256Hex(secret)),
            isNull(mcpDownloads.usedAt),
            gt(mcpDownloads.expiresAt, sql`now()`),
            exists(activeToken),
          ),
        )
        .returning()
      if (ticket === undefined) throw notFound(EXPIRED_MESSAGE)
      const snapshot = await workflows.read(ticket.userId, ticket.workflowId)
      const target: SkillPackageTarget | null =
        ticket.skillId !== null
          ? { skillId: ticket.skillId }
          : ticket.agentId !== null
            ? { agentId: ticket.agentId }
            : null
      const pkg = target === null ? null : skillPackage(snapshot.workspace, target)
      if (pkg === null) throw notFound(EXPIRED_MESSAGE)
      return { fileName: `${pkg.name}.tar`, body: buildTar(pkg.files) }
    },
  }
}

export type McpDownloadService = ReturnType<typeof createMcpDownloadService>
