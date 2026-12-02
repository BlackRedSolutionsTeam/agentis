import type { ApplyOpsFailure } from '@agentis/core/commands'
import type { CallToolResult } from '@modelcontextprotocol/server'
import { ProblemError } from '../http/problem'
import { RevisionNotKeptError } from '../workflows/service'
import type { McpContext, ToolAccess } from './context'

export const MAX_TOOL_TEXT_CHARS = 256_000

export class OpsFailedError extends Error {
  readonly failure: ApplyOpsFailure
  readonly batch: boolean

  constructor(failure: ApplyOpsFailure, batch: boolean) {
    super(failure.message)
    this.name = 'OpsFailedError'
    this.failure = failure
    this.batch = batch
  }
}

export class ToolInputError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ToolInputError'
  }
}

export function success(text: string, data: Record<string, unknown>): CallToolResult {
  return {
    content: [
      { type: 'text', text },
      { type: 'text', text: JSON.stringify(data) },
    ],
    structuredContent: data,
  }
}

export function failure(text: string): CallToolResult {
  return { content: [{ type: 'text', text }], isError: true }
}

function describeFieldProblems(error: ProblemError): string {
  const problems = error.options.errors ?? []
  if (problems.length === 0) return ''
  return ` Problems: ${problems
    .slice(0, 10)
    .map((problem) =>
      problem.field === '' ? problem.message : `${problem.field}: ${problem.message}`,
    )
    .join(' | ')}`
}

function describeConflict(error: ProblemError): string {
  const current = error.options.current
  if (current === undefined) {
    return 'The workflow changed since you read it. Re-read it with get_workflow_graph and retry.'
  }
  return `Revision conflict: the workflow is now at revision ${current.revision} (last edited from ${current.lastEditSource} at ${current.updatedAt}). Nothing was changed. Re-read it with get_workflow_graph and retry with expectedRevision ${current.revision}.`
}

function describeProblem(error: ProblemError): string {
  switch (error.code) {
    case 'not_found':
      if (error.detail.startsWith('Projeto')) {
        return 'Project not found. It may not exist, belong to another account or be deleted. Call list_projects to get a valid projectId.'
      }
      return 'Workflow not found. It may not exist, belong to another account or be deleted. Call list_workflows to get a valid workflowId.'
    case 'revision_conflict':
      return describeConflict(error)
    case 'workflow_limit':
      return 'The account reached the limit of 200 workflows. Delete one with delete_workflow before creating another.'
    case 'project_name_taken':
      return `${error.detail.replace(/^Já existe um projeto chamado /, 'A project named ').replace(/\.$/, '')} already exists. Pick another name or use the existing project (list_projects).`
    case 'project_limit':
      return 'The account reached the safety limit of 1000 projects. Ask the user to delete one in the Agentis app before creating another.'
    case 'workflow_linked':
      return 'This workflow is a linked copy from the Agentis community: it is read-only and only receives updates from its author. Nothing was changed. Ask the user to click "Desvincular para editar" in the Agentis app (or duplicate_workflow to get an editable copy).'
    case 'storage_quota':
      return 'The account storage quota is full. Delete workflows with delete_workflow or shorten the content before writing more.'
    case 'document_too_large':
      return 'The workflow would exceed the 20 MB limit. Shorten instructions or supporting files.'
    case 'invalid_document':
      return `The change would produce an invalid workflow, so nothing was saved.${describeFieldProblems(error)}`
    case 'validation_failed':
      return `Invalid input.${describeFieldProblems(error)}`
    default:
      return `${error.code}: ${error.detail}`
  }
}

function describeOpsFailure(error: OpsFailedError): string {
  const { failure: detail } = error
  const where = error.batch ? `ops[${detail.index}] (${detail.op}) failed` : `${detail.op} failed`
  const candidates =
    detail.candidates === undefined || detail.candidates.length === 0
      ? ''
      : ` Candidates: ${detail.candidates.join('; ')}.`
  return `${where}: ${detail.message}${candidates} Nothing was changed.`
}

export function toToolError(error: unknown, context: McpContext): CallToolResult {
  if (error instanceof OpsFailedError) return failure(describeOpsFailure(error))
  if (error instanceof ToolInputError) return failure(error.message)
  if (error instanceof RevisionNotKeptError) {
    return failure(
      `Revision ${error.revision} is not kept: the workflow is at revision ${error.current} and only the most recent revisions are stored. Call list_revisions to see the ones you can use. Nothing was changed.`,
    )
  }
  if (error instanceof ProblemError) return failure(describeProblem(error))
  context.logger.error('Falha inesperada em ferramenta MCP', {
    name: error instanceof Error ? error.name : typeof error,
  })
  return failure('Unexpected server error. Try again; if it keeps failing, tell the user.')
}

const SCOPE_MESSAGE =
  'This token is read-only, so it cannot change anything. Ask the user to create a read-write token in Agentis under Conta > Conectar IA and reconnect.'

export async function runTool(
  context: McpContext,
  tool: string,
  options: { access: ToolAccess; workflowId?: string },
  run: () => Promise<CallToolResult>,
): Promise<CallToolResult> {
  if (options.access === 'write' && context.principal.scope !== 'write') {
    return failure(SCOPE_MESSAGE)
  }
  const startedAt = performance.now()
  let result: CallToolResult
  try {
    result = await run()
  } catch (error) {
    result = toToolError(error, context)
  }
  context.logger.info('mcp_tool', {
    tool,
    tokenId: context.principal.tokenId,
    userId: context.principal.userId,
    ...(options.workflowId === undefined ? {} : { workflowId: options.workflowId }),
    ok: result.isError !== true,
    ms: Math.round(performance.now() - startedAt),
  })
  return result
}
