import { randomBytes } from 'node:crypto'
import { LIMITS, err, ok, validateFilePath } from '@agentis/core'
import { applyOps } from '@agentis/core/commands'
import { and, eq, exists, gt, isNull, lt, sql } from 'drizzle-orm'
import type { Database } from '../db/client'
import { mcpTokens, mcpUploads } from '../db/schema'
import { ProblemError, notFound } from '../http/problem'
import { sha256Hex } from '../security/hash'
import type { WorkflowService } from '../workflows/service'

export const UPLOAD_LIMITS = {
  ttlMinutes: 15,
  bodyBytes: LIMITS.fileContent * 4,
  openPerToken: 50,
} as const

const SECRET_PREFIX = 'agu_'
const SECRET_PATTERN = /^agu_[A-Za-z0-9_-]{43}$/
const EXPIRED_MESSAGE =
  'Link de envio inválido, vencido ou já usado. Peça outro com create_file_upload.'

export interface NewUpload {
  userId: string
  tokenId: string
  workflowId: string
  skillId: string
  path: string
}

export interface CreatedUpload {
  secret: string
  expiresAt: string
}

export interface UploadDone {
  workflowId: string
  skillId: string
  path: string
  chars: number
  revision: number
}

function invalidContent(message: string): ProblemError {
  return new ProblemError('validation_failed', message, {
    errors: [{ field: 'content', code: 'invalid', message }],
  })
}

export function decodeUploadBody(body: ArrayBuffer): string {
  let content: string
  try {
    content = new TextDecoder('utf-8', { fatal: true }).decode(body)
  } catch {
    throw invalidContent('O arquivo precisa ser texto em UTF-8.')
  }
  if (content.length === 0) throw invalidContent('O arquivo veio vazio.')
  if (content.length > LIMITS.fileContent) {
    throw invalidContent(`O arquivo aceita no máximo ${LIMITS.fileContent} caracteres.`)
  }
  return content
}

export function createMcpUploadService(deps: { db: Database; workflows: WorkflowService }) {
  const { db, workflows } = deps

  return {
    async create(input: NewUpload): Promise<CreatedUpload> {
      const path = validateFilePath(input.path)
      if (!path.ok) {
        throw new ProblemError('validation_failed', path.error.message, {
          errors: [{ field: 'path', code: path.error.code, message: path.error.message }],
        })
      }
      await db
        .delete(mcpUploads)
        .where(and(eq(mcpUploads.userId, input.userId), lt(mcpUploads.expiresAt, sql`now()`)))
      const open = await db.$count(
        mcpUploads,
        and(eq(mcpUploads.tokenId, input.tokenId), isNull(mcpUploads.usedAt)),
      )
      if (open >= UPLOAD_LIMITS.openPerToken) {
        throw new ProblemError(
          'rate_limited',
          `Há ${UPLOAD_LIMITS.openPerToken} links de envio abertos. Use-os ou espere ${UPLOAD_LIMITS.ttlMinutes} minutos.`,
        )
      }
      const secret = `${SECRET_PREFIX}${randomBytes(32).toString('base64url')}`
      const [row] = await db
        .insert(mcpUploads)
        .values({
          userId: input.userId,
          tokenId: input.tokenId,
          workflowId: input.workflowId,
          skillId: input.skillId,
          path: path.value,
          secretHash: sha256Hex(secret),
          expiresAt: sql`now() + make_interval(mins => ${UPLOAD_LIMITS.ttlMinutes})`,
        })
        .returning({ expiresAt: mcpUploads.expiresAt })
      if (row === undefined) throw new Error('Falha ao gravar o link de envio.')
      return { secret, expiresAt: row.expiresAt.toISOString() }
    },

    async consume(secret: string, content: string, clientName: string): Promise<UploadDone> {
      if (!SECRET_PATTERN.test(secret)) throw notFound(EXPIRED_MESSAGE)
      const activeWriteToken = db
        .select({ id: mcpTokens.id })
        .from(mcpTokens)
        .where(
          and(
            eq(mcpTokens.id, mcpUploads.tokenId),
            isNull(mcpTokens.revokedAt),
            gt(mcpTokens.expiresAt, sql`now()`),
            eq(mcpTokens.scope, 'write'),
          ),
        )
      const [ticket] = await db
        .update(mcpUploads)
        .set({ usedAt: sql`now()` })
        .where(
          and(
            eq(mcpUploads.secretHash, sha256Hex(secret)),
            isNull(mcpUploads.usedAt),
            gt(mcpUploads.expiresAt, sql`now()`),
            exists(activeWriteToken),
          ),
        )
        .returning()
      if (ticket === undefined) throw notFound(EXPIRED_MESSAGE)
      const outcome = await workflows.mutateWorkflow(
        ticket.userId,
        ticket.workflowId,
        undefined,
        (workspace) => {
          const applied = applyOps(
            workspace,
            [
              {
                op: 'update_skill',
                skill: ticket.skillId,
                upsertFiles: [{ path: ticket.path, content }],
              },
            ],
            { autoLayout: false },
          )
          return applied.ok ? ok(applied.value.workspace) : err(applied.error)
        },
        { source: 'mcp', clientName, summary: `create_file_upload ${ticket.path}` },
      )
      if (!outcome.ok) {
        throw new ProblemError('validation_failed', outcome.error.message, {
          errors: [{ field: 'content', code: outcome.error.code, message: outcome.error.message }],
        })
      }
      return {
        workflowId: ticket.workflowId,
        skillId: ticket.skillId,
        path: ticket.path,
        chars: content.length,
        revision: outcome.summary.revision,
      }
    },
  }
}

export type McpUploadService = ReturnType<typeof createMcpUploadService>
