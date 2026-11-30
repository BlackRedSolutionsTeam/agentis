import type { Workspace } from '@agentis/core'
import { ApiError } from '@/shared/api/http'
import { RevisionConflictError } from '@/shared/api/workflowsApi'
import type { SaveResult, WorkflowSummary } from '@/shared/api/contract'

export interface SaveApi {
  save: (
    id: string,
    revision: number,
    document: unknown,
    keepalive?: boolean,
  ) => Promise<SaveResult>
}

export interface WorkflowSync {
  readonly workflowId: string
  revision: () => number
  adopt: (revision: number) => void
  save: (workspace: Workspace, keepalive?: boolean) => Promise<void>
}

export function createWorkflowSync(
  api: SaveApi,
  workflowId: string,
  initialRevision: number,
  onSaved?: (summary: WorkflowSummary) => void,
): WorkflowSync {
  let revision = initialRevision

  return {
    workflowId,
    revision: () => revision,
    adopt: (next) => {
      if (next > revision) revision = next
    },
    save: async (workspace, keepalive = false) => {
      if (workspace.id !== workflowId) return
      const result = await api.save(workflowId, revision, workspace, keepalive)
      revision = result.revision
      if (result.summary !== undefined) onSaved?.(result.summary)
    },
  }
}

export function isConflictError(cause: unknown): boolean {
  return cause instanceof RevisionConflictError
}

const remoteApplied = new WeakSet<Workspace>()

export function markRemoteWorkspace(workspace: Workspace): Workspace {
  remoteApplied.add(workspace)
  return workspace
}

export function isRemoteWorkspace(workspace: Workspace): boolean {
  return remoteApplied.has(workspace)
}

const RETRYABLE_CLIENT_STATUSES = new Set([408, 429])

export function isPermanentSaveError(cause: unknown): boolean {
  if (!(cause instanceof ApiError)) return false
  return cause.status >= 400 && cause.status < 500 && !RETRYABLE_CLIENT_STATUSES.has(cause.status)
}
