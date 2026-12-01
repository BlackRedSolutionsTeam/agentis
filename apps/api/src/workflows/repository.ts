import {
  and,
  asc,
  count,
  desc,
  eq,
  getTableColumns,
  ilike,
  inArray,
  isNotNull,
  isNull,
  lt,
  or,
  sql,
  type SQL,
} from 'drizzle-orm'
import type { Database } from '../db/client'
import { projects, workflows } from '../db/schema'
import { PROJECT_FILTER_NONE, type ListWorkflowsQuery } from '../contract'

export type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0]
export type Executor = Database | Transaction
export type WorkflowRow = typeof workflows.$inferSelect
export type NewWorkflowRow = typeof workflows.$inferInsert

const activeProjectId = sql<
  string | null
>`(select p.id from ${projects} as p where p.id = "workflows"."project_id" and p.deleted_at is null)`

const workflowColumns = { ...getTableColumns(workflows), projectId: activeProjectId }

function escapeLike(term: string): string {
  return term.replace(/[\\%_]/g, (char) => `\\${char}`)
}

function activeOf(ownerId: string, extra?: SQL): SQL | undefined {
  return and(eq(workflows.ownerId, ownerId), isNull(workflows.deletedAt), extra)
}

function searchFilter(term: string | undefined): SQL | undefined {
  if (term === undefined || term === '') return undefined
  const pattern = `%${escapeLike(term)}%`
  return or(ilike(workflows.name, pattern), ilike(workflows.description, pattern))
}

function projectFilter(project: string | undefined): SQL | undefined {
  if (project === undefined) return undefined
  if (project === PROJECT_FILTER_NONE) return sql`${activeProjectId} is null`
  return sql`${activeProjectId} = ${project}`
}

function orderOf(query: ListWorkflowsQuery): SQL[] {
  const direction = query.order === 'asc' ? asc : desc
  const column =
    query.sort === 'name'
      ? sql`lower(${workflows.name})`
      : query.sort === 'created'
        ? workflows.createdAt
        : workflows.updatedAt
  return [direction(column), direction(workflows.id)]
}

export async function listOwned(
  db: Executor,
  ownerId: string,
  query: ListWorkflowsQuery,
): Promise<{ rows: WorkflowRow[]; total: number }> {
  const where = activeOf(ownerId, and(searchFilter(query.q), projectFilter(query.project)))
  const rows = await db
    .select(workflowColumns)
    .from(workflows)
    .where(where)
    .orderBy(...orderOf(query))
    .limit(query.limit)
    .offset(query.offset)
  const [counted] = await db.select({ total: count() }).from(workflows).where(where)
  return { rows, total: counted?.total ?? 0 }
}

export async function countActive(db: Executor, ownerId: string): Promise<number> {
  const [row] = await db.select({ total: count() }).from(workflows).where(activeOf(ownerId))
  return row?.total ?? 0
}

export async function sumActiveBytes(db: Executor, ownerId: string): Promise<number> {
  const [row] = await db
    .select({ total: sql<number>`coalesce(sum(${workflows.sizeBytes}), 0)::float8` })
    .from(workflows)
    .where(activeOf(ownerId))
  return row?.total ?? 0
}

export async function findOwned(
  db: Executor,
  ownerId: string,
  id: string,
  options: { lock?: boolean } = {},
): Promise<WorkflowRow | undefined> {
  const query = db
    .select(workflowColumns)
    .from(workflows)
    .where(activeOf(ownerId, eq(workflows.id, id)))
  const [row] = options.lock === true ? await query.for('update') : await query
  return row
}

export async function findRestorable(
  db: Executor,
  ownerId: string,
  id: string,
  windowMinutes: number,
): Promise<WorkflowRow | undefined> {
  const [row] = await db
    .select()
    .from(workflows)
    .where(
      and(
        eq(workflows.ownerId, ownerId),
        eq(workflows.id, id),
        isNotNull(workflows.deletedAt),
        sql`${workflows.deletedAt} > now() - make_interval(mins => ${windowMinutes})`,
      ),
    )
    .for('update')
  return row
}

export async function insertWorkflow(db: Executor, row: NewWorkflowRow): Promise<WorkflowRow> {
  const [inserted] = await db.insert(workflows).values(row).returning(workflowColumns)
  if (inserted === undefined) throw new Error('Falha ao gravar o workflow.')
  return inserted
}

export type WorkflowChanges = Partial<
  Pick<
    NewWorkflowRow,
    | 'name'
    | 'description'
    | 'document'
    | 'documentVersion'
    | 'agentCount'
    | 'skillCount'
    | 'linkCount'
    | 'delegationCount'
    | 'sizeBytes'
    | 'thumbnail'
    | 'lastEditSource'
  >
>

export async function updateWorkflow(
  db: Executor,
  ownerId: string,
  id: string,
  changes: WorkflowChanges,
): Promise<WorkflowRow> {
  const [updated] = await db
    .update(workflows)
    .set({ ...changes, revision: sql`${workflows.revision} + 1`, updatedAt: sql`now()` })
    .where(and(eq(workflows.id, id), eq(workflows.ownerId, ownerId)))
    .returning(workflowColumns)
  if (updated === undefined) throw new Error('Falha ao atualizar o workflow.')
  return updated
}

export async function markDeleted(db: Executor, ownerId: string, id: string): Promise<boolean> {
  const rows = await db
    .update(workflows)
    .set({ deletedAt: sql`now()` })
    .where(activeOf(ownerId, eq(workflows.id, id)))
    .returning({ id: workflows.id })
  return rows.length > 0
}

export async function clearDeleted(
  db: Executor,
  ownerId: string,
  id: string,
): Promise<WorkflowRow> {
  const [row] = await db
    .update(workflows)
    .set({
      deletedAt: null,
      projectId: sql`case when ${activeProjectId} is null then null else ${workflows.projectId} end`,
    })
    .where(and(eq(workflows.id, id), eq(workflows.ownerId, ownerId)))
    .returning(workflowColumns)
  if (row === undefined) throw new Error('Falha ao restaurar o workflow.')
  return row
}

export async function purgeDeleted(
  db: Executor,
  windowMinutes: number,
  ownerId?: string,
): Promise<void> {
  await db
    .delete(workflows)
    .where(
      and(
        isNotNull(workflows.deletedAt),
        lt(workflows.deletedAt, sql`now() - make_interval(mins => ${windowMinutes})`),
        ownerId === undefined ? undefined : eq(workflows.ownerId, ownerId),
      ),
    )
}

export async function countOwnedActive(
  db: Executor,
  ownerId: string,
  ids: readonly string[],
): Promise<number> {
  const [row] = await db
    .select({ total: count() })
    .from(workflows)
    .where(activeOf(ownerId, inArray(workflows.id, [...ids])))
  return row?.total ?? 0
}

export async function setProject(
  db: Executor,
  ownerId: string,
  ids: readonly string[],
  projectId: string | null,
): Promise<number> {
  const rows = await db
    .update(workflows)
    .set({ projectId })
    .where(activeOf(ownerId, inArray(workflows.id, [...ids])))
    .returning({ id: workflows.id })
  return rows.length
}

export async function countUnassigned(db: Executor, ownerId: string): Promise<number> {
  const [row] = await db
    .select({ total: count() })
    .from(workflows)
    .where(activeOf(ownerId, sql`${activeProjectId} is null`))
  return row?.total ?? 0
}

export async function activeIdsInProject(
  db: Executor,
  ownerId: string,
  projectId: string,
): Promise<string[]> {
  const rows = await db
    .select({ id: workflows.id })
    .from(workflows)
    .where(activeOf(ownerId, eq(workflows.projectId, projectId)))
    .orderBy(asc(workflows.id))
  return rows.map((row) => row.id)
}

export async function lockOwner(db: Transaction, ownerId: string): Promise<void> {
  await db.execute(sql`select pg_advisory_xact_lock(hashtext(${ownerId}))`)
}
