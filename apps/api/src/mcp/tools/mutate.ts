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
  summary?: string
}

function targetOf(op: Op): string {
  switch (op.op) {
    case 'create_agent':
    case 'create_skill':
      return op.name
    case 'update_agent':
    case 'delete_agent':
      return op.agent
    case 'update_skill':
    case 'delete_skill':
      return op.skill
    case 'link_skill':
    case 'unlink_skill':
      return `${op.agent} -> ${op.skill}`
    case 'delegate':
    case 'undelegate':
      return `${op.from} -> ${op.to}`
    case 'update_workflow':
      return Object.keys(op.set).join(', ')
  }
}

export function describeOps(ops: readonly Op[], batch: boolean): string {
  if (!batch && ops.length === 1 && ops[0] !== undefined) {
    const [op] = ops
    return `${op.op} ${targetOf(op)}`.trim()
  }
  const counts = new Map<string, number>()
  for (const op of ops) counts.set(op.op, (counts.get(op.op) ?? 0) + 1)
  return `apply_ops: ${[...counts].map(([name, count]) => `${count} ${name}`).join(', ')}`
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
    {
      source: 'mcp',
      clientName: context.clientName,
      summary: request.summary ?? describeOps(request.ops, request.batch ?? false),
    },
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
  summary: string,
): Promise<{ summary: WorkflowSummary; workspace: Workspace }> {
  const outcome = await context.workflows.mutateWorkflow(
    context.principal.userId,
    workflowId,
    expectedRevision,
    change,
    { source: 'mcp', clientName: context.clientName, summary },
  )
  if (!outcome.ok) throw new Error('Alteração recusada.')
  return { summary: outcome.summary, workspace: outcome.workspace }
}
