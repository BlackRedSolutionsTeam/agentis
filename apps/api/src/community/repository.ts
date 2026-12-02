import { and, asc, count, desc, eq, gt, ilike, isNull, or, sql, type SQL } from 'drizzle-orm'
import { alias } from 'drizzle-orm/pg-core'
import { communityListings, communityStars, users, workflows } from '../db/schema'
import type { ListCommunityQuery } from '../contract'
import type { Executor, Transaction, WorkflowRecord } from '../workflows/repository'
import { recordRevisions } from '../workflows/revisions'

export type ListingRecord = typeof communityListings.$inferSelect

export interface SyncedCopy {
  id: string
  revision: number
  updatedAt: Date
}

export interface ListingView {
  id: string
  workflowId: string
  ownerId: string
  name: string
  description: string
  authorName: string
  starCount: number
  copyCount: number
  agentCount: number
  skillCount: number
  thumbnail: WorkflowRecord['thumbnail']
  sharedAt: Date
  updatedAt: Date
  starredByMe: boolean
  myCopyId: string | null
}

const original = alias(workflows, 'original')

function escapeLike(term: string): string {
  return term.replace(/[\\%_]/g, (char) => `\\${char}`)
}

export async function syncCopies(
  db: Executor,
  ownerId: string,
  workflowId?: string,
): Promise<SyncedCopy[]> {
  const synced = await db
    .update(workflows)
    .set({
      name: sql`${original.name}`,
      description: sql`${original.description}`,
      document: sql`jsonb_set(${original.document}, '{id}', to_jsonb(${workflows.id}::text))`,
      documentVersion: sql`${original.documentVersion}`,
      agentCount: sql`${original.agentCount}`,
      skillCount: sql`${original.skillCount}`,
      linkCount: sql`${original.linkCount}`,
      delegationCount: sql`${original.delegationCount}`,
      sizeBytes: sql`${original.sizeBytes}`,
      thumbnail: sql`${original.thumbnail}`,
      sourceRevision: sql`${original.revision}`,
      revision: sql`${workflows.revision} + 1`,
      lastEditSource: 'community',
      updatedAt: sql`now()`,
    })
    .from(communityListings)
    .innerJoin(original, eq(original.id, communityListings.workflowId))
    .where(
      and(
        eq(workflows.ownerId, ownerId),
        isNull(workflows.deletedAt),
        eq(workflows.sourceListingId, communityListings.id),
        eq(communityListings.shared, true),
        isNull(original.deletedAt),
        gt(original.revision, sql`coalesce(${workflows.sourceRevision}, 0)`),
        workflowId === undefined ? undefined : eq(workflows.id, workflowId),
      ),
    )
    .returning({ id: workflows.id, revision: workflows.revision, updatedAt: workflows.updatedAt })
  await recordRevisions(
    db,
    synced.map((copy) => copy.id),
    { source: 'community', clientName: null, summary: 'Atualização do original da comunidade' },
  )
  return synced
}

const copyCount = sql<number>`(select count(*)::int from ${workflows} as c where c.source_listing_id = "community_listings"."id" and c.deleted_at is null)`

export async function findListingOfWorkflow(
  db: Executor,
  workflowId: string,
): Promise<(ListingRecord & { copyCount: number }) | undefined> {
  const [row] = await db
    .select({
      id: communityListings.id,
      workflowId: communityListings.workflowId,
      ownerId: communityListings.ownerId,
      shared: communityListings.shared,
      sharedAt: communityListings.sharedAt,
      unsharedAt: communityListings.unsharedAt,
      starCount: communityListings.starCount,
      createdAt: communityListings.createdAt,
      updatedAt: communityListings.updatedAt,
      copyCount,
    })
    .from(communityListings)
    .where(eq(communityListings.workflowId, workflowId))
  return row
}

export async function shareListing(
  tx: Transaction,
  ownerId: string,
  workflowId: string,
): Promise<void> {
  await tx
    .insert(communityListings)
    .values({ workflowId, ownerId, shared: true })
    .onConflictDoUpdate({
      target: communityListings.workflowId,
      set: {
        shared: true,
        sharedAt: sql`case when ${communityListings.shared} then ${communityListings.sharedAt} else now() end`,
        updatedAt: sql`now()`,
      },
    })
}

export async function unshareListing(tx: Transaction, workflowId: string): Promise<void> {
  await tx
    .update(communityListings)
    .set({ shared: false, unsharedAt: sql`now()`, updatedAt: sql`now()` })
    .where(and(eq(communityListings.workflowId, workflowId), eq(communityListings.shared, true)))
}

function viewColumns(viewerId: string) {
  return {
    id: communityListings.id,
    workflowId: communityListings.workflowId,
    ownerId: communityListings.ownerId,
    name: original.name,
    description: original.description,
    authorName: users.name,
    starCount: communityListings.starCount,
    copyCount,
    agentCount: original.agentCount,
    skillCount: original.skillCount,
    thumbnail: original.thumbnail,
    sharedAt: communityListings.sharedAt,
    updatedAt: original.updatedAt,
    starredByMe: sql<boolean>`exists (select 1 from ${communityStars} as s where s.listing_id = "community_listings"."id" and s.user_id = ${viewerId})`,
    myCopyId: sql<
      string | null
    >`(select c.id from ${workflows} as c where c.source_listing_id = "community_listings"."id" and c.owner_id = ${viewerId} and c.deleted_at is null limit 1)`,
  }
}

function visible(extra?: SQL): SQL | undefined {
  return and(eq(communityListings.shared, true), isNull(original.deletedAt), extra)
}

function searchFilter(term: string | undefined): SQL | undefined {
  if (term === undefined || term === '') return undefined
  const pattern = `%${escapeLike(term)}%`
  return or(ilike(original.name, pattern), ilike(original.description, pattern))
}

function orderOf(sort: ListCommunityQuery['sort']): SQL[] {
  if (sort === 'recent') return [desc(communityListings.sharedAt), desc(communityListings.id)]
  return [
    desc(communityListings.starCount),
    desc(communityListings.sharedAt),
    desc(communityListings.id),
  ]
}

export async function listVisibleListings(
  db: Executor,
  viewerId: string,
  query: ListCommunityQuery,
): Promise<{ rows: ListingView[]; total: number }> {
  const where = visible(searchFilter(query.q))
  const rows = await db
    .select(viewColumns(viewerId))
    .from(communityListings)
    .innerJoin(original, eq(original.id, communityListings.workflowId))
    .innerJoin(users, eq(users.id, communityListings.ownerId))
    .where(where)
    .orderBy(...orderOf(query.sort))
    .limit(query.limit)
    .offset(query.offset)
  const [counted] = await db
    .select({ total: count() })
    .from(communityListings)
    .innerJoin(original, eq(original.id, communityListings.workflowId))
    .where(where)
  return { rows, total: counted?.total ?? 0 }
}

export async function findVisibleListing(
  db: Executor,
  viewerId: string,
  listingId: string,
): Promise<ListingView | undefined> {
  const [row] = await db
    .select(viewColumns(viewerId))
    .from(communityListings)
    .innerJoin(original, eq(original.id, communityListings.workflowId))
    .innerJoin(users, eq(users.id, communityListings.ownerId))
    .where(visible(eq(communityListings.id, listingId)))
  return row
}

export async function findVisibleOriginal(
  db: Executor,
  listingId: string,
  options: { lock?: boolean } = {},
): Promise<{ listing: ListingRecord; original: WorkflowRecord } | undefined> {
  const query = db
    .select({ listing: communityListings, original })
    .from(communityListings)
    .innerJoin(original, eq(original.id, communityListings.workflowId))
    .where(visible(eq(communityListings.id, listingId)))
  const [row] =
    options.lock === true ? await query.for('update', { of: communityListings }) : await query
  return row
}

export async function findActiveCopyId(
  db: Executor,
  ownerId: string,
  listingId: string,
): Promise<string | undefined> {
  const [row] = await db
    .select({ id: workflows.id })
    .from(workflows)
    .where(
      and(
        eq(workflows.ownerId, ownerId),
        eq(workflows.sourceListingId, listingId),
        isNull(workflows.deletedAt),
      ),
    )
    .orderBy(asc(workflows.createdAt))
    .limit(1)
  return row?.id
}

export async function addStar(tx: Transaction, listingId: string, userId: string): Promise<number> {
  const inserted = await tx
    .insert(communityStars)
    .values({ listingId, userId })
    .onConflictDoNothing()
    .returning({ listingId: communityStars.listingId })
  return changeStarCount(tx, listingId, inserted.length)
}

export async function removeStar(
  tx: Transaction,
  listingId: string,
  userId: string,
): Promise<number> {
  const removed = await tx
    .delete(communityStars)
    .where(and(eq(communityStars.listingId, listingId), eq(communityStars.userId, userId)))
    .returning({ listingId: communityStars.listingId })
  return changeStarCount(tx, listingId, -removed.length)
}

async function changeStarCount(tx: Transaction, listingId: string, delta: number): Promise<number> {
  const [row] =
    delta === 0
      ? await tx
          .select({ starCount: communityListings.starCount })
          .from(communityListings)
          .where(eq(communityListings.id, listingId))
      : await tx
          .update(communityListings)
          .set({ starCount: sql`${communityListings.starCount} + ${delta}`, updatedAt: sql`now()` })
          .where(eq(communityListings.id, listingId))
          .returning({ starCount: communityListings.starCount })
  if (row === undefined) throw new Error('Falha ao contar as estrelas.')
  return row.starCount
}

export async function forgetStarsOf(db: Executor, userId: string): Promise<void> {
  await db.execute(sql`
    with removed as (
      delete from ${communityStars} where user_id = ${userId} returning listing_id
    )
    update ${communityListings} as l
    set star_count = greatest(l.star_count - r.total, 0)
    from (select listing_id, count(*)::int as total from removed group by listing_id) as r
    where l.id = r.listing_id
  `)
}

export async function detachCopy(db: Executor, ownerId: string, id: string): Promise<void> {
  await db
    .update(workflows)
    .set({ sourceListingId: null, sourceRevision: null })
    .where(and(eq(workflows.ownerId, ownerId), eq(workflows.id, id), isNull(workflows.deletedAt)))
}
