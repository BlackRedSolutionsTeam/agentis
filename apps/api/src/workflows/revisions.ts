import { and, desc, eq, sql } from 'drizzle-orm'
import { workflowRevisions, workflows, type LastEditSource } from '../db/schema'
import type { Executor } from './repository'

export const REVISIONS_KEPT = 30
export const REVISION_SUMMARY_CHARS = 300

export interface RevisionMeta {
  source: LastEditSource
  clientName: string | null
  summary: string
}

export interface RevisionEntry {
  revision: number
  createdAt: string
  source: LastEditSource
  clientName: string | null
  summary: string
}

export interface StoredRevision extends RevisionEntry {
  document: unknown
  documentVersion: number
}

export function clipSummary(text: string): string {
  const flat = text.replace(/\s+/g, ' ').trim()
  return flat.length <= REVISION_SUMMARY_CHARS
    ? flat
    : `${flat.slice(0, REVISION_SUMMARY_CHARS - 1)}…`
}

export async function recordRevisions(
  db: Executor,
  workflowIds: readonly string[],
  meta: RevisionMeta,
): Promise<void> {
  if (workflowIds.length === 0) return
  const ids = sql.join(
    workflowIds.map((id) => sql`${id}::uuid`),
    sql`, `,
  )
  await db.execute(sql`
    insert into ${workflowRevisions}
      (workflow_id, owner_id, revision, document, document_version, source, client_name, summary)
    select w.id, w.owner_id, w.revision, w.document, w.document_version,
      ${meta.source}, ${meta.clientName}, ${clipSummary(meta.summary)}
    from ${workflows} as w
    where w.id in (${ids})
    on conflict (workflow_id, revision) do nothing
  `)
  await db.execute(sql`
    delete from ${workflowRevisions} as r
    using ${workflows} as w
    where w.id = r.workflow_id
      and r.workflow_id in (${ids})
      and r.revision <= w.revision - ${REVISIONS_KEPT}
  `)
}

function entryOf(row: typeof workflowRevisions.$inferSelect): RevisionEntry {
  return {
    revision: row.revision,
    createdAt: row.createdAt.toISOString(),
    source: row.source,
    clientName: row.clientName,
    summary: row.summary,
  }
}

export async function listRevisions(
  db: Executor,
  ownerId: string,
  workflowId: string,
  limit: number,
): Promise<RevisionEntry[]> {
  const rows = await db
    .select()
    .from(workflowRevisions)
    .where(
      and(eq(workflowRevisions.ownerId, ownerId), eq(workflowRevisions.workflowId, workflowId)),
    )
    .orderBy(desc(workflowRevisions.revision))
    .limit(limit)
  return rows.map(entryOf)
}

export async function findRevision(
  db: Executor,
  ownerId: string,
  workflowId: string,
  revision: number,
): Promise<StoredRevision | undefined> {
  const [row] = await db
    .select()
    .from(workflowRevisions)
    .where(
      and(
        eq(workflowRevisions.ownerId, ownerId),
        eq(workflowRevisions.workflowId, workflowId),
        eq(workflowRevisions.revision, revision),
      ),
    )
  if (row === undefined) return undefined
  return { ...entryOf(row), document: row.document, documentVersion: row.documentVersion }
}
