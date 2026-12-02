import {
  CURRENT_AGENT_FILE_VERSION,
  LIMITS,
  createWorkspace,
  duplicateWorkspace,
  newId,
  updateWorkspace,
  withExampleContent,
  type DomainError,
  type Result,
  type Workspace,
} from '@agentis/core'
import type { AgentFileError } from '@agentis/core/agent-file'
import type { Database } from '../db/client'
import type { LastEditSource } from '../db/schema'
import { syncCopies } from '../community/repository'
import {
  API_LIMITS,
  type CommunityRef,
  type ListWorkflowsQuery,
  type MoveWorkflowsResult,
  type RevisionHead,
  type SaveWorkflowResult,
  type WorkflowDetail,
  type WorkflowList,
  type WorkflowSummary,
} from '../contract'
import { ProblemError, notFound } from '../http/problem'
import { findActiveProject, purgeDeletedProjects } from '../projects/repository'
import { requireOwnProject } from '../projects/service'
import { checkWorkspaceDocument } from './documentCodec'
import type { WorkflowEvents } from './events'
import {
  clearDeleted,
  countActive,
  countOwnedActive,
  findManyOwned,
  findOwned,
  findRestorable,
  insertWorkflow,
  listOwned,
  lockOwner,
  markDeleted,
  purgeDeleted,
  setProject,
  sumActiveBytes,
  updateWorkflow,
  type WorkflowChanges,
  type Transaction,
  type WorkflowRecord,
  type WorkflowRow,
} from './repository'
import {
  REVISIONS_KEPT,
  findRevision,
  listRevisions,
  recordRevisions,
  type RevisionEntry,
  type RevisionMeta,
} from './revisions'
import { buildThumbnail, workspaceCounts } from './summary'

export interface EditMeta {
  source: LastEditSource
  clientId?: string
  clientName?: string
  summary?: string
}

const DEFAULT_SUMMARIES: Record<LastEditSource, string> = {
  web: 'Edição no app',
  mcp: 'Edição pelo MCP',
  import: 'Importação',
  community: 'Atualização do original da comunidade',
}

const CREATED_SUMMARIES: Record<LastEditSource, string> = {
  web: 'Criado no app',
  mcp: 'Criado pelo MCP',
  import: 'Importado',
  community: 'Importado da comunidade',
}

export function revisionMetaOf(meta: EditMeta): RevisionMeta {
  return {
    source: meta.source,
    clientName: meta.clientName ?? null,
    summary: meta.summary ?? DEFAULT_SUMMARIES[meta.source],
  }
}

export class RevisionNotKeptError extends Error {
  readonly revision: number
  readonly current: number

  constructor(revision: number, current: number) {
    super(`Revisão ${revision} não está guardada.`)
    this.name = 'RevisionNotKeptError'
    this.revision = revision
    this.current = current
  }
}

export const WEB_EDIT: EditMeta = { source: 'web' }

export interface ProjectOption {
  projectId?: string | null | undefined
  summary?: string | undefined
}

interface ProjectTarget {
  id: string | null
  strict: boolean
}

const NO_PROJECT: ProjectTarget = { id: null, strict: true }

function targetOf(option: ProjectOption): ProjectTarget {
  return { id: option.projectId ?? null, strict: true }
}

export interface WorkflowSnapshot {
  workspace: Workspace
  revision: number
  updatedAt: string
  lastEditSource: LastEditSource
  projectId: string | null
  community: CommunityRef | null
}

export type MutateOutcome<E> =
  { ok: true; summary: WorkflowSummary; workspace: Workspace } | { ok: false; error: E }

interface Computed {
  workspace: Workspace
  sizeBytes: number
}

type ComputeResult<E> = { ok: true; computed: Computed } | { ok: false; error: E }

const DEFAULT_NAME = 'Novo workflow'
const EXAMPLE_NAME = 'Exemplo: revisão de código'

function headOf(row: WorkflowRow): RevisionHead {
  return {
    revision: row.revision,
    updatedAt: row.updatedAt.toISOString(),
    lastEditSource: row.lastEditSource,
  }
}

export function communityOf(row: WorkflowRow): CommunityRef | null {
  if (row.sourceListingId !== null) {
    return { kind: 'copy', listingId: row.sourceListingId, following: row.following }
  }
  if (row.ownListingId !== null) {
    return { kind: 'source', listingId: row.ownListingId, shared: row.ownListingShared === true }
  }
  return null
}

export function linkedProblem(): ProblemError {
  return new ProblemError(
    'workflow_linked',
    'Esta é uma cópia da comunidade e só recebe as atualizações do autor. Desvincule para editar.',
  )
}

export function toSummary(row: WorkflowRow): WorkflowSummary {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    agentCount: row.agentCount,
    skillCount: row.skillCount,
    linkCount: row.linkCount,
    delegationCount: row.delegationCount,
    revision: row.revision,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    lastEditSource: row.lastEditSource,
    thumbnail: row.thumbnail,
    projectId: row.projectId,
    community: communityOf(row),
  }
}

function documentProblems(errors: readonly AgentFileError[], field: string) {
  return errors.map((error) => ({ field, code: error.code, message: error.message }))
}

function changesFor(computed: Computed, meta: EditMeta): WorkflowChanges {
  const { workspace } = computed
  return {
    name: workspace.name,
    description: workspace.description,
    document: workspace,
    documentVersion: CURRENT_AGENT_FILE_VERSION,
    ...workspaceCounts(workspace),
    sizeBytes: computed.sizeBytes,
    thumbnail: buildThumbnail(workspace),
    lastEditSource: meta.source,
  }
}

export function assertSize(sizeBytes: number): void {
  if (sizeBytes > LIMITS.agentFileBytes) {
    throw new ProblemError('document_too_large', 'O workflow passou do tamanho máximo de 20 MB.')
  }
}

export async function assertQuota(
  tx: Transaction,
  userId: string,
  addedBytes: number,
): Promise<void> {
  if (addedBytes <= 0) return
  const used = await sumActiveBytes(tx, userId)
  if (used + addedBytes > API_LIMITS.storageBytesPerUser) {
    throw new ProblemError(
      'storage_quota',
      `A conta usa ${formatMegabytes(used)} MB de ${formatMegabytes(API_LIMITS.storageBytesPerUser)} MB. Exclua workflows ou reduza o conteúdo.`,
    )
  }
}

export async function assertBelowWorkflowLimit(tx: Transaction, userId: string): Promise<void> {
  if ((await countActive(tx, userId)) >= API_LIMITS.workflowsPerUser) {
    throw new ProblemError(
      'workflow_limit',
      `Você atingiu o limite de ${API_LIMITS.workflowsPerUser} workflows. Exclua algum para criar outro.`,
    )
  }
}

function formatMegabytes(bytes: number): string {
  return (bytes / (1024 * 1024)).toFixed(1)
}

export function loadWorkspace(row: WorkflowRecord): {
  workspace: Workspace
  migratedFrom?: number
} {
  const check = checkWorkspaceDocument(row.document, row.documentVersion)
  if (!check.ok) throw new Error(`Documento gravado inválido no workflow ${row.id}.`)
  return {
    workspace: check.workspace,
    ...(check.migratedFrom === undefined ? {} : { migratedFrom: check.migratedFrom }),
  }
}

function domainProblem(error: DomainError): ProblemError {
  return new ProblemError('validation_failed', error.message, {
    errors: [{ field: error.field ?? '', code: error.code, message: error.message }],
  })
}

export function createWorkflowService(deps: { db: Database; events: WorkflowEvents }) {
  const { db, events } = deps

  async function pull(userId: string, id?: string): Promise<void> {
    const synced = await syncCopies(db, userId, id)
    for (const copy of synced) {
      events.publish(copy.id, {
        type: 'updated',
        data: {
          revision: copy.revision,
          updatedAt: copy.updatedAt.toISOString(),
          source: 'community',
        },
      })
    }
  }

  async function findPulled(userId: string, id: string): Promise<WorkflowRow> {
    await pull(userId, id)
    const row = await findOwned(db, userId, id)
    if (row === undefined) throw notFound('Workflow não encontrado.')
    return row
  }

  async function lockedUpdate<E>(
    userId: string,
    id: string,
    expectedRevision: number | undefined,
    compute: (load: () => Workspace) => ComputeResult<E>,
    meta: EditMeta,
  ): Promise<{ ok: true; row: WorkflowRow; workspace: Workspace } | { ok: false; error: E }> {
    const outcome = await db.transaction(async (tx) => {
      await lockOwner(tx, userId)
      const row = await findOwned(tx, userId, id, { lock: true })
      if (row === undefined) throw notFound('Workflow não encontrado.')
      if (row.sourceListingId !== null) throw linkedProblem()
      if (expectedRevision !== undefined && row.revision !== expectedRevision) {
        throw new ProblemError(
          'revision_conflict',
          'O workflow foi alterado em outro lugar. Recarregue antes de salvar.',
          { current: headOf(row) },
        )
      }
      const result = compute(() => loadWorkspace(row).workspace)
      if (!result.ok) return result
      assertSize(result.computed.sizeBytes)
      await assertQuota(tx, userId, result.computed.sizeBytes - row.sizeBytes)
      const updated = await updateWorkflow(tx, userId, id, changesFor(result.computed, meta))
      await recordRevisions(tx, [id], revisionMetaOf(meta))
      return { ok: true as const, row: updated, workspace: result.computed.workspace }
    })
    if (outcome.ok) {
      events.publish(id, {
        type: 'updated',
        data: {
          revision: outcome.row.revision,
          updatedAt: outcome.row.updatedAt.toISOString(),
          source: meta.source,
          ...(meta.clientId === undefined ? {} : { clientId: meta.clientId }),
          ...(meta.clientName === undefined ? {} : { clientName: meta.clientName }),
        },
      })
    }
    return outcome
  }

  interface ValidWorkspace {
    workspace: Workspace
    sizeBytes: number
  }

  function validated(workspace: Workspace): ValidWorkspace {
    const check = checkWorkspaceDocument(workspace)
    if (!check.ok) {
      throw new ProblemError('invalid_document', 'O documento do workflow é inválido.', {
        errors: documentProblems(check.errors, 'document'),
      })
    }
    return { workspace: check.workspace, sizeBytes: check.sizeBytes }
  }

  async function projectIdFor(
    tx: Transaction,
    userId: string,
    target: ProjectTarget,
  ): Promise<string | null> {
    if (target.id === null) return null
    if (target.strict) return (await requireOwnProject(tx, userId, target.id)).id
    return (await findActiveProject(tx, userId, target.id))?.id ?? null
  }

  async function createRow(
    userId: string,
    valid: ValidWorkspace,
    source: LastEditSource,
    target: ProjectTarget = NO_PROJECT,
    summary: string = CREATED_SUMMARIES[source],
  ): Promise<WorkflowRow> {
    assertSize(valid.sizeBytes)
    const { workspace } = valid
    return db.transaction(async (tx) => {
      await lockOwner(tx, userId)
      const projectId = await projectIdFor(tx, userId, target)
      await assertBelowWorkflowLimit(tx, userId)
      await assertQuota(tx, userId, valid.sizeBytes)
      const row = await insertWorkflow(tx, {
        id: workspace.id,
        ownerId: userId,
        documentVersion: CURRENT_AGENT_FILE_VERSION,
        document: workspace,
        sizeBytes: valid.sizeBytes,
        thumbnail: buildThumbnail(workspace),
        lastEditSource: source,
        projectId,
        name: workspace.name,
        description: workspace.description,
        ...workspaceCounts(workspace),
      })
      await recordRevisions(tx, [row.id], { source, clientName: null, summary })
      return row
    })
  }

  function domainOrThrow(result: Result<Workspace, DomainError>): Workspace {
    if (!result.ok) throw domainProblem(result.error)
    return result.value
  }

  async function mutateWorkflow<E>(
    userId: string,
    id: string,
    expectedRevision: number | undefined,
    fn: (workspace: Workspace) => Result<Workspace, E>,
    meta: EditMeta,
  ): Promise<MutateOutcome<E>> {
    const result = await lockedUpdate(
      userId,
      id,
      expectedRevision,
      (load): ComputeResult<E> => {
        const next = fn(load())
        if (!next.ok) return { ok: false, error: next.error }
        const check = checkWorkspaceDocument({ ...next.value, id })
        if (!check.ok) {
          throw new ProblemError('invalid_document', 'A alteração gerou um documento inválido.', {
            errors: documentProblems(check.errors, 'document'),
          })
        }
        return { ok: true, computed: { workspace: check.workspace, sizeBytes: check.sizeBytes } }
      },
      meta,
    )
    if (!result.ok) return result
    return { ok: true, summary: toSummary(result.row), workspace: result.workspace }
  }

  async function move(
    userId: string,
    workflowIds: readonly string[],
    projectId: string | null,
  ): Promise<MoveWorkflowsResult> {
    const ids = [...new Set(workflowIds)]
    return db.transaction(async (tx) => {
      await lockOwner(tx, userId)
      if (projectId !== null) await requireOwnProject(tx, userId, projectId)
      if ((await countOwnedActive(tx, userId, ids)) !== ids.length) {
        throw notFound('Workflow não encontrado.')
      }
      return { moved: await setProject(tx, userId, ids, projectId) }
    })
  }

  return {
    mutateWorkflow,
    move,
    pull,

    async createFromWorkspace(
      userId: string,
      workspace: Workspace,
      source: LastEditSource = 'web',
      options: ProjectOption = {},
    ): Promise<WorkflowSummary> {
      return toSummary(
        await createRow(
          userId,
          validated({ ...workspace, id: newId() }),
          source,
          targetOf(options),
          options.summary,
        ),
      )
    },

    async read(userId: string, id: string): Promise<WorkflowSnapshot> {
      const row = await findPulled(userId, id)
      return {
        workspace: loadWorkspace(row).workspace,
        revision: row.revision,
        updatedAt: row.updatedAt.toISOString(),
        lastEditSource: row.lastEditSource,
        projectId: row.projectId,
        community: communityOf(row),
      }
    },

    async list(userId: string, query: ListWorkflowsQuery): Promise<WorkflowList> {
      await pull(userId)
      const { rows, total } = await listOwned(db, userId, query)
      return {
        usage: {
          bytes: await sumActiveBytes(db, userId),
          limitBytes: API_LIMITS.storageBytesPerUser,
        },
        items: rows.map(toSummary),
        total,
        limit: query.limit,
        offset: query.offset,
      }
    },

    async create(
      userId: string,
      input: {
        name?: string | undefined
        example?: boolean | undefined
        projectId?: string | null | undefined
      },
    ): Promise<WorkflowDetail> {
      const name = input.name ?? (input.example === true ? EXAMPLE_NAME : DEFAULT_NAME)
      const base = domainOrThrow(createWorkspace(name))
      const workspace = input.example === true ? withExampleContent(base) : base
      const row = await createRow(userId, validated(workspace), 'web', targetOf(input))
      return {
        id: row.id,
        revision: row.revision,
        updatedAt: row.updatedAt.toISOString(),
        document: row.document,
      }
    },

    async get(userId: string, id: string): Promise<WorkflowDetail> {
      const row = await findPulled(userId, id)
      const base = { id: row.id, revision: row.revision, updatedAt: row.updatedAt.toISOString() }
      if (row.documentVersion === CURRENT_AGENT_FILE_VERSION)
        return { ...base, document: row.document }
      const loaded = loadWorkspace(row)
      return {
        ...base,
        document: loaded.workspace,
        ...(loaded.migratedFrom === undefined ? {} : { migratedFrom: loaded.migratedFrom }),
      }
    },

    async readMany(userId: string, ids: readonly string[]): Promise<Map<string, Workspace>> {
      const rows = await findManyOwned(db, userId, ids)
      return new Map(rows.map((row) => [row.id, loadWorkspace(row).workspace]))
    },

    async revisions(
      userId: string,
      id: string,
      limit: number,
    ): Promise<{ revision: number; items: RevisionEntry[] }> {
      const row = await findPulled(userId, id)
      return { revision: row.revision, items: await listRevisions(db, userId, id, limit) }
    },

    async readRevision(
      userId: string,
      id: string,
      revision: number,
    ): Promise<{ workspace: Workspace; entry: RevisionEntry; current: number }> {
      const row = await findPulled(userId, id)
      const stored = await findRevision(db, userId, id, revision)
      if (stored === undefined) throw new RevisionNotKeptError(revision, row.revision)
      const check = checkWorkspaceDocument(stored.document, stored.documentVersion)
      if (!check.ok) throw new Error(`Revisão ${revision} inválida no workflow ${id}.`)
      const entry: RevisionEntry = {
        revision: stored.revision,
        createdAt: stored.createdAt,
        source: stored.source,
        clientName: stored.clientName,
        summary: stored.summary,
      }
      return { workspace: { ...check.workspace, id }, entry, current: row.revision }
    },

    revisionsKept: REVISIONS_KEPT,

    async head(userId: string, id: string): Promise<RevisionHead> {
      return headOf(await findPulled(userId, id))
    },

    async save(
      userId: string,
      id: string,
      input: { revision: number; document: Record<string, unknown> },
      meta: EditMeta,
    ): Promise<SaveWorkflowResult> {
      const check = checkWorkspaceDocument(input.document)
      if (!check.ok) {
        throw new ProblemError('invalid_document', 'O documento do workflow é inválido.', {
          errors: documentProblems(check.errors, 'document'),
        })
      }
      if (check.workspace.id !== id) {
        throw new ProblemError(
          'document_id_mismatch',
          'O id dentro do documento precisa ser o mesmo da rota.',
        )
      }
      const computed = { workspace: check.workspace, sizeBytes: check.sizeBytes }
      const result = await lockedUpdate(
        userId,
        id,
        input.revision,
        () => ({ ok: true, computed }),
        meta,
      )
      if (!result.ok) throw new Error('Salvamento recusado.')
      return {
        revision: result.row.revision,
        updatedAt: result.row.updatedAt.toISOString(),
        summary: toSummary(result.row),
      }
    },

    async patch(
      userId: string,
      id: string,
      input: {
        name?: string | undefined
        description?: string | undefined
        revision?: number | undefined
        projectId?: string | null | undefined
      },
      meta: EditMeta,
    ): Promise<WorkflowSummary> {
      const { projectId } = input
      if (input.name === undefined && input.description === undefined) {
        if (projectId === undefined) throw new ProblemError('validation_failed', 'Nada a alterar.')
        await move(userId, [id], projectId)
        const row = await findOwned(db, userId, id)
        if (row === undefined) throw notFound('Workflow não encontrado.')
        return toSummary(row)
      }
      if (projectId !== undefined && projectId !== null) {
        await requireOwnProject(db, userId, projectId)
      }
      const outcome = await mutateWorkflow(
        userId,
        id,
        input.revision,
        (workspace) =>
          updateWorkspace(workspace, {
            ...(input.name === undefined ? {} : { name: input.name }),
            ...(input.description === undefined ? {} : { description: input.description }),
          }),
        meta,
      )
      if (!outcome.ok) throw domainProblem(outcome.error)
      if (projectId === undefined) return outcome.summary
      await move(userId, [id], projectId)
      return { ...outcome.summary, projectId }
    },

    async duplicate(
      userId: string,
      id: string,
      name: string | undefined,
      source: LastEditSource = 'web',
      options: ProjectOption = {},
    ): Promise<WorkflowSummary> {
      const row = await findPulled(userId, id)
      const copyName = name ?? `${row.name.slice(0, LIMITS.name - 8).trimEnd()} (cópia)`
      const copy = domainOrThrow(duplicateWorkspace(loadWorkspace(row).workspace, copyName))
      const target: ProjectTarget =
        options.projectId === undefined ? { id: row.projectId, strict: false } : targetOf(options)
      return toSummary(
        await createRow(
          userId,
          validated(copy),
          source,
          target,
          options.summary ?? `Cópia de "${row.name}"`,
        ),
      )
    },

    async remove(userId: string, id: string): Promise<void> {
      const removed = await markDeleted(db, userId, id)
      if (!removed) throw notFound('Workflow não encontrado.')
      await purgeDeleted(db, API_LIMITS.restoreWindowMinutes, userId)
      events.publish(id, { type: 'deleted', data: {} })
    },

    async restore(userId: string, id: string): Promise<WorkflowSummary> {
      return db.transaction(async (tx) => {
        await lockOwner(tx, userId)
        const row = await findRestorable(tx, userId, id, API_LIMITS.restoreWindowMinutes)
        if (row === undefined) {
          throw notFound('Este workflow não pode mais ser restaurado.')
        }
        await assertBelowWorkflowLimit(tx, userId)
        await assertQuota(tx, userId, row.sizeBytes)
        return toSummary(await clearDeleted(tx, userId, id))
      })
    },

    async purgeExpired(): Promise<void> {
      await purgeDeleted(db, API_LIMITS.restoreWindowMinutes)
      await purgeDeletedProjects(db, API_LIMITS.restoreWindowMinutes)
    },
  }
}

export type WorkflowService = ReturnType<typeof createWorkflowService>
