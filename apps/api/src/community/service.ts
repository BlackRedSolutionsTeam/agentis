import { CURRENT_AGENT_FILE_VERSION, canShare, listingPreview, newId } from '@agentis/core'
import type { Database } from '../db/client'
import type {
  CommunityListing,
  CommunityListingDetail,
  CommunityListingPage,
  CommunityStarResult,
  CommunityStatus,
  ListCommunityQuery,
  WorkflowSummary,
} from '../contract'
import { ProblemError, notFound } from '../http/problem'
import { requireOwnProject } from '../projects/service'
import { checkWorkspaceDocument } from '../workflows/documentCodec'
import { findOwned, insertWorkflow, lockOwner, type Transaction } from '../workflows/repository'
import { recordRevisions } from '../workflows/revisions'
import {
  assertBelowWorkflowLimit,
  assertQuota,
  assertSize,
  linkedProblem,
  loadWorkspace,
  toSummary,
  type WorkflowService,
} from '../workflows/service'
import { buildThumbnail, workspaceCounts } from '../workflows/summary'
import {
  addStar,
  detachCopy,
  findActiveCopyId,
  findListingOfWorkflow,
  findVisibleListing,
  findVisibleOriginal,
  forgetStarsOf,
  listVisibleListings,
  removeStar,
  shareListing,
  unshareListing,
  type ListingView,
} from './repository'

const LISTING_NOT_FOUND = 'Este workflow não está disponível na comunidade.'
const WORKFLOW_NOT_FOUND = 'Workflow não encontrado.'

function toListing(row: ListingView, viewerId: string): CommunityListing {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    author: { name: row.authorName },
    starCount: row.starCount,
    copyCount: row.copyCount,
    agentCount: row.agentCount,
    skillCount: row.skillCount,
    thumbnail: row.thumbnail,
    sharedAt: row.sharedAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    starredByMe: row.starredByMe,
    mine: row.ownerId === viewerId,
    myCopyId: row.myCopyId,
  }
}

function ownListingProblem(detail: string): ProblemError {
  return new ProblemError('own_listing', detail)
}

async function statusOf(db: Database | Transaction, workflowId: string) {
  const listing = await findListingOfWorkflow(db, workflowId)
  if (listing === undefined) return null
  return {
    listingId: listing.id,
    shared: listing.shared,
    starCount: listing.starCount,
    copyCount: listing.copyCount,
    sharedAt: listing.sharedAt.toISOString(),
  } satisfies CommunityStatus
}

export function createCommunityService(deps: { db: Database; workflows: WorkflowService }) {
  const { db, workflows } = deps

  async function requireVisibleListing(
    tx: Transaction,
    userId: string,
    listingId: string,
  ): Promise<string> {
    const found = await findVisibleOriginal(tx, listingId, { lock: true })
    if (found === undefined) throw notFound(LISTING_NOT_FOUND)
    if (found.listing.ownerId === userId) {
      throw ownListingProblem('Você não pode dar estrela no próprio workflow.')
    }
    return found.listing.id
  }

  return {
    async status(userId: string, workflowId: string): Promise<CommunityStatus | null> {
      const row = await findOwned(db, userId, workflowId)
      if (row === undefined) throw notFound(WORKFLOW_NOT_FOUND)
      return statusOf(db, workflowId)
    },

    async setShared(
      userId: string,
      workflowId: string,
      shared: boolean,
    ): Promise<CommunityStatus | null> {
      return db.transaction(async (tx) => {
        await lockOwner(tx, userId)
        const row = await findOwned(tx, userId, workflowId, { lock: true })
        if (row === undefined) throw notFound(WORKFLOW_NOT_FOUND)
        if (shared) {
          if (row.sourceListingId !== null) throw linkedProblem()
          const allowed = canShare(loadWorkspace(row).workspace)
          if (!allowed.ok) throw new ProblemError('listing_empty', allowed.error.message)
          await shareListing(tx, userId, workflowId)
        } else {
          await unshareListing(tx, workflowId)
        }
        return statusOf(tx, workflowId)
      })
    },

    async detach(userId: string, workflowId: string): Promise<WorkflowSummary> {
      await workflows.pull(userId, workflowId)
      await detachCopy(db, userId, workflowId)
      const row = await findOwned(db, userId, workflowId)
      if (row === undefined) throw notFound(WORKFLOW_NOT_FOUND)
      return toSummary(row)
    },

    async list(userId: string, query: ListCommunityQuery): Promise<CommunityListingPage> {
      const { rows, total } = await listVisibleListings(db, userId, query)
      return {
        items: rows.map((row) => toListing(row, userId)),
        total,
        limit: query.limit,
        offset: query.offset,
      }
    },

    async get(userId: string, listingId: string): Promise<CommunityListingDetail> {
      const row = await findVisibleListing(db, userId, listingId)
      if (row === undefined) throw notFound(LISTING_NOT_FOUND)
      const found = await findVisibleOriginal(db, listingId)
      if (found === undefined) throw notFound(LISTING_NOT_FOUND)
      return {
        ...toListing(row, userId),
        ...listingPreview(loadWorkspace(found.original).workspace),
      }
    },

    async star(userId: string, listingId: string): Promise<CommunityStarResult> {
      return db.transaction(async (tx) => {
        const id = await requireVisibleListing(tx, userId, listingId)
        return { starred: true, starCount: await addStar(tx, id, userId) }
      })
    },

    async unstar(userId: string, listingId: string): Promise<CommunityStarResult> {
      return db.transaction(async (tx) => {
        const id = await requireVisibleListing(tx, userId, listingId)
        return { starred: false, starCount: await removeStar(tx, id, userId) }
      })
    },

    async importListing(
      userId: string,
      listingId: string,
      input: { projectId?: string | null | undefined },
    ): Promise<WorkflowSummary> {
      const row = await db.transaction(async (tx) => {
        await lockOwner(tx, userId)
        const found = await findVisibleOriginal(tx, listingId)
        if (found === undefined) throw notFound(LISTING_NOT_FOUND)
        const { listing, original } = found
        if (listing.ownerId === userId) {
          throw ownListingProblem('Este workflow é seu. Use Duplicar para ter outra cópia.')
        }
        const existing = await findActiveCopyId(tx, userId, listing.id)
        if (existing !== undefined) {
          throw new ProblemError('already_imported', 'Você já tem uma cópia deste workflow.', {
            workflowId: existing,
          })
        }
        const projectId =
          input.projectId === undefined || input.projectId === null
            ? null
            : (await requireOwnProject(tx, userId, input.projectId)).id
        const id = newId()
        const check = checkWorkspaceDocument({ ...loadWorkspace(original).workspace, id })
        if (!check.ok) throw new Error(`Documento inválido na listagem ${listing.id}.`)
        assertSize(check.sizeBytes)
        await assertBelowWorkflowLimit(tx, userId)
        await assertQuota(tx, userId, check.sizeBytes)
        const { workspace } = check
        const inserted = await insertWorkflow(tx, {
          id,
          ownerId: userId,
          name: workspace.name,
          description: workspace.description,
          document: workspace,
          documentVersion: CURRENT_AGENT_FILE_VERSION,
          sizeBytes: check.sizeBytes,
          thumbnail: buildThumbnail(workspace),
          lastEditSource: 'import',
          projectId,
          sourceListingId: listing.id,
          sourceRevision: original.revision,
          ...workspaceCounts(workspace),
        })
        await recordRevisions(tx, [inserted.id], {
          source: 'import',
          clientName: null,
          summary: 'Importado da comunidade',
        })
        return inserted
      })
      return toSummary(row)
    },

    forgetUser(userId: string): Promise<void> {
      return forgetStarsOf(db, userId)
    },
  }
}

export type CommunityService = ReturnType<typeof createCommunityService>
