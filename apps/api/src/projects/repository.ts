import {
  and,
  asc,
  count,
  eq,
  getTableColumns,
  isNotNull,
  isNull,
  lt,
  ne,
  sql,
  type SQL,
} from 'drizzle-orm'
import { projects, workflows } from '../db/schema'
import type { Executor } from '../workflows/repository'

export type ProjectRow = typeof projects.$inferSelect
export type NewProjectRow = typeof projects.$inferInsert
export type ProjectWithCount = ProjectRow & { workflowCount: number }

const workflowCount = sql<number>`(select count(*)::int from ${workflows} as w where w.project_id = "projects"."id" and w.deleted_at is null)`

const projectColumns = { ...getTableColumns(projects), workflowCount }

function activeOf(ownerId: string, extra?: SQL): SQL | undefined {
  return and(eq(projects.ownerId, ownerId), isNull(projects.deletedAt), extra)
}

export async function listActiveProjects(
  db: Executor,
  ownerId: string,
): Promise<ProjectWithCount[]> {
  return db
    .select(projectColumns)
    .from(projects)
    .where(activeOf(ownerId))
    .orderBy(asc(projects.position), asc(projects.id))
}

export async function findActiveProject(
  db: Executor,
  ownerId: string,
  id: string,
): Promise<ProjectWithCount | undefined> {
  const [row] = await db
    .select(projectColumns)
    .from(projects)
    .where(activeOf(ownerId, eq(projects.id, id)))
  return row
}

export async function countActiveProjects(db: Executor, ownerId: string): Promise<number> {
  const [row] = await db.select({ total: count() }).from(projects).where(activeOf(ownerId))
  return row?.total ?? 0
}

export async function isNameTaken(
  db: Executor,
  ownerId: string,
  nameKey: string,
  exceptId?: string,
): Promise<boolean> {
  const [row] = await db
    .select({ id: projects.id })
    .from(projects)
    .where(
      activeOf(
        ownerId,
        and(
          eq(projects.nameKey, nameKey),
          exceptId === undefined ? undefined : ne(projects.id, exceptId),
        ),
      ),
    )
    .limit(1)
  return row !== undefined
}

export async function insertProject(db: Executor, row: NewProjectRow): Promise<ProjectWithCount> {
  const [inserted] = await db.insert(projects).values(row).returning(projectColumns)
  if (inserted === undefined) throw new Error('Falha ao gravar o projeto.')
  return inserted
}

export type ProjectChanges = Partial<Pick<NewProjectRow, 'name' | 'nameKey' | 'color' | 'position'>>

export async function updateProject(
  db: Executor,
  ownerId: string,
  id: string,
  changes: ProjectChanges,
): Promise<ProjectWithCount> {
  const [updated] = await db
    .update(projects)
    .set({ ...changes, updatedAt: sql`now()` })
    .where(activeOf(ownerId, eq(projects.id, id)))
    .returning(projectColumns)
  if (updated === undefined) throw new Error('Falha ao atualizar o projeto.')
  return updated
}

export async function markProjectDeleted(
  db: Executor,
  ownerId: string,
  id: string,
): Promise<Date | undefined> {
  const [row] = await db
    .update(projects)
    .set({ deletedAt: sql`now()` })
    .where(activeOf(ownerId, eq(projects.id, id)))
    .returning({ deletedAt: projects.deletedAt })
  return row?.deletedAt ?? undefined
}

export async function findRestorableProject(
  db: Executor,
  ownerId: string,
  id: string,
  windowMinutes: number,
): Promise<ProjectRow | undefined> {
  const [row] = await db
    .select()
    .from(projects)
    .where(
      and(
        eq(projects.ownerId, ownerId),
        eq(projects.id, id),
        isNotNull(projects.deletedAt),
        sql`${projects.deletedAt} > now() - make_interval(mins => ${windowMinutes})`,
      ),
    )
    .for('update')
  return row
}

export async function clearProjectDeleted(
  db: Executor,
  ownerId: string,
  id: string,
): Promise<ProjectWithCount> {
  const [row] = await db
    .update(projects)
    .set({ deletedAt: null })
    .where(and(eq(projects.id, id), eq(projects.ownerId, ownerId)))
    .returning(projectColumns)
  if (row === undefined) throw new Error('Falha ao restaurar o projeto.')
  return row
}

export async function purgeDeletedProjects(
  db: Executor,
  windowMinutes: number,
  ownerId?: string,
): Promise<void> {
  await db
    .delete(projects)
    .where(
      and(
        isNotNull(projects.deletedAt),
        lt(projects.deletedAt, sql`now() - make_interval(mins => ${windowMinutes})`),
        ownerId === undefined ? undefined : eq(projects.ownerId, ownerId),
      ),
    )
}

export async function setProjectPositions(
  db: Executor,
  ownerId: string,
  slots: readonly { id: string; position: number }[],
): Promise<void> {
  for (const slot of slots) {
    await db
      .update(projects)
      .set({ position: slot.position })
      .where(activeOf(ownerId, eq(projects.id, slot.id)))
  }
}
