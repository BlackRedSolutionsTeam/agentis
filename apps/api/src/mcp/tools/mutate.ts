import type { Workspace } from '@agentis/core'
import { applyOps, type ApplyOpsSuccess, type Op } from '@agentis/core/commands'
import { err, ok, type Result } from '@agentis/core'
import type { WorkflowSummary } from '../../contract'
import type { McpContext } from '../context'
import { OpsFailedError } from '../toolKit'

export interface OpsOutcome {
  summary: WorkflowSummary
  workspace: Workspace
  applied: ApplyOpsSuccess
}

export interface OpsRequest {
  workflowId: string
  expectedRevision: number | undefined
  ops: readonly Op[]
  autoLayout?: boolean
  batch?: boolean
}

export async function mutateWithOps(context: McpContext, request: OpsRequest): Promise<OpsOutcome> {
  let applied: ApplyOpsSuccess | undefined
  const outcome = await context.workflows.mutateWorkflow(
    context.principal.userId,
    request.workflowId,
    request.expectedRevision,
    (workspace) => {
      const result = applyOps(workspace, request.ops, {
        autoLayout: request.autoLayout ?? true,
      })
      if (!result.ok) return err(result.error)
      applied = result.value
      return ok(result.value.workspace)
    },
    { source: 'mcp', clientName: context.clientName },
  )
  if (!outcome.ok) throw new OpsFailedError(outcome.error, request.batch ?? false)
  if (applied === undefined) throw new Error('Lote aplicado sem resultado.')
  return { summary: outcome.summary, workspace: outcome.workspace, applied }
}

export async function mutateWorkspace(
  context: McpContext,
  workflowId: string,
  expectedRevision: number | undefined,
  change: (workspace: Workspace) => Result<Workspace, never>,
): Promise<{ summary: WorkflowSummary; workspace: Workspace }> {
  const outcome = await context.workflows.mutateWorkflow(
    context.principal.userId,
    workflowId,
    expectedRevision,
    change,
    { source: 'mcp', clientName: context.clientName },
  )
  if (!outcome.ok) throw new Error('Alteração recusada.')
  return { summary: outcome.summary, workspace: outcome.workspace }
}
