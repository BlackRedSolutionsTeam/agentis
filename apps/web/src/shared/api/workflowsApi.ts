import { apiJson, apiRequest, ApiError, isApiError } from './http'
import {
  importResultSchema,
  revisionConflictSchema,
  saveResultSchema,
  workflowDetailSchema,
  workflowHeadSchema,
  workflowListSchema,
  workflowSummarySchema,
  type ImportResult,
  type RevisionConflict,
  type SaveResult,
  type SortOrder,
  type WorkflowDetail,
  type WorkflowHead,
  type WorkflowList,
  type WorkflowSort,
  type WorkflowSummary,
} from './contract'

export interface ListParams {
  q?: string
  sort?: WorkflowSort
  order?: SortOrder
  limit?: number
  offset?: number
}

export function listQuery(params: ListParams): string {
  const query = new URLSearchParams()
  if (params.q !== undefined && params.q !== '') query.set('q', params.q)
  if (params.sort !== undefined) query.set('sort', params.sort)
  if (params.order !== undefined) query.set('order', params.order)
  if (params.limit !== undefined) query.set('limit', String(params.limit))
  if (params.offset !== undefined) query.set('offset', String(params.offset))
  const text = query.toString()
  return text === '' ? '' : `?${text}`
}

function path(id: string, suffix = ''): string {
  return `/api/workflows/${encodeURIComponent(id)}${suffix}`
}

export class RevisionConflictError extends Error {
  readonly current: RevisionConflict | null

  constructor(current: RevisionConflict | null) {
    super('O workflow foi alterado em outro lugar.')
    this.name = 'RevisionConflictError'
    this.current = current
  }
}

export function asConflict(cause: unknown): RevisionConflictError | null {
  if (cause instanceof RevisionConflictError) return cause
  if (!isApiError(cause, 'revision_conflict')) return null
  const parsed = revisionConflictSchema.safeParse(cause.current)
  return new RevisionConflictError(parsed.success ? parsed.data : null)
}

export const workflowsApi = {
  list: (params: ListParams = {}): Promise<WorkflowList> =>
    apiJson(`/api/workflows${listQuery(params)}`, workflowListSchema),

  get: (id: string): Promise<WorkflowDetail> => apiJson(path(id), workflowDetailSchema),

  head: (id: string, signal?: AbortSignal): Promise<WorkflowHead> =>
    apiJson(path(id, '/head'), workflowHeadSchema, signal === undefined ? {} : { signal }),

  create: (input: { name?: string; example?: boolean }): Promise<WorkflowDetail> =>
    apiJson('/api/workflows', workflowDetailSchema, { method: 'POST', json: input }),

  save: async (
    id: string,
    revision: number,
    document: unknown,
    keepalive = false,
  ): Promise<SaveResult> => {
    try {
      return await apiJson(path(id), saveResultSchema, {
        method: 'PUT',
        json: { revision, document },
        withClientId: true,
        keepalive,
      })
    } catch (cause) {
      const conflict = asConflict(cause)
      if (conflict !== null) throw conflict
      throw cause
    }
  },

  patch: async (
    id: string,
    patch: { name?: string; description?: string; revision?: number },
  ): Promise<WorkflowSummary> => {
    try {
      return await apiJson(path(id), workflowSummarySchema, { method: 'PATCH', json: patch })
    } catch (cause) {
      const conflict = asConflict(cause)
      if (conflict !== null) throw conflict
      throw cause
    }
  },

  duplicate: (id: string, name?: string): Promise<WorkflowSummary> =>
    apiJson(path(id, '/duplicate'), workflowSummarySchema, {
      method: 'POST',
      json: name === undefined ? {} : { name },
    }),

  remove: async (id: string): Promise<void> => {
    await apiRequest(path(id), { method: 'DELETE' })
  },

  restore: (id: string): Promise<WorkflowSummary> =>
    apiJson(path(id, '/restore'), workflowSummarySchema, { method: 'POST' }),

  importAgentFile: (text: string): Promise<ImportResult> =>
    apiJson('/api/workflows/import', importResultSchema, { method: 'POST', text }),
}

export function describeImportFailure(cause: unknown): string[] {
  if (cause instanceof ApiError && cause.errors.length > 0) {
    return cause.errors.map((error) => error.message)
  }
  return [cause instanceof Error ? cause.message : 'Não foi possível importar o arquivo.']
}
