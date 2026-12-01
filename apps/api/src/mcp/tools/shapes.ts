import {
  EXPORT_TARGET_IDS,
  analyzeDelegations,
  longestChain,
  validateWorkspace,
  type Issue,
  type Workspace,
} from '@agentis/core'
import { z } from 'zod'
import type { WorkflowSummary } from '../../contract'
import type { McpContext } from '../context'

export const workflowIdSchema = z
  .uuid()
  .describe('Id of the workflow, as returned by list_workflows or create_workflow.')

export const projectIdSchema = z
  .uuid()
  .describe('Id of the project, as returned by list_projects or create_project.')

export const expectedRevisionSchema = z
  .number()
  .int()
  .min(1)
  .optional()
  .describe(
    'Optional guard. If the workflow is no longer at this revision the call fails without changing anything. Use the revision returned by get_workflow_graph or by your previous write.',
  )

export const targetsSchema = z
  .array(z.enum(EXPORT_TARGET_IDS))
  .min(1)
  .describe('Export targets: claude-code, codex, cursor, gemini-cli.')

export const countsShape = z.object({
  agents: z.number(),
  skills: z.number(),
  links: z.number(),
  delegations: z.number(),
})

export const projectRefShape = z.object({ id: z.string(), name: z.string() }).nullable()

export const workflowSummaryShape = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string(),
  counts: countsShape,
  revision: z.number(),
  updatedAt: z.string(),
  lastEditSource: z.enum(['web', 'mcp', 'import']),
  project: projectRefShape,
})

export const issueShape = z.object({
  code: z.string(),
  severity: z.enum(['error', 'warning']),
  message: z.string(),
  target: z.object({
    kind: z.enum(['agent', 'skill', 'workflow']),
    slug: z.string().optional(),
    field: z.string().optional(),
  }),
})

export const problemsShape = z.object({
  errors: z.number(),
  warnings: z.number(),
  issues: z.array(issueShape),
  omitted: z.number(),
})

export const itemRefShape = z.object({ id: z.string(), slug: z.string(), name: z.string() })

export type IssueView = z.infer<typeof issueShape>
export type ProblemsView = z.infer<typeof problemsShape>

const MAX_ISSUES = 30

export type ProjectIndex = ReadonlyMap<string, { id: string; name: string }>

export async function loadProjectIndex(context: McpContext): Promise<ProjectIndex> {
  const { items } = await context.projects.list(context.principal.userId)
  return new Map(items.map((item) => [item.id, { id: item.id, name: item.name }]))
}

export function projectRefOf(
  projectId: string | null,
  index: ProjectIndex,
): { id: string; name: string } | null {
  return projectId === null ? null : (index.get(projectId) ?? null)
}

export function toWorkflowView(summary: WorkflowSummary, index: ProjectIndex) {
  return {
    id: summary.id,
    name: summary.name,
    description: summary.description,
    counts: {
      agents: summary.agentCount,
      skills: summary.skillCount,
      links: summary.linkCount,
      delegations: summary.delegationCount,
    },
    revision: summary.revision,
    updatedAt: summary.updatedAt,
    lastEditSource: summary.lastEditSource,
    project: projectRefOf(summary.projectId, index),
  }
}

function targetOf(ws: Workspace, issue: Issue): IssueView['target'] {
  const { kind, id, field } = issue.target
  const fieldPart = field === undefined ? {} : { field }
  if (kind === 'workspace') return { kind: 'workflow', ...fieldPart }
  const slug =
    kind === 'agent'
      ? ws.agents.find((agent) => agent.id === id)?.slug
      : ws.skills.find((skill) => skill.id === id)?.slug
  return { kind, ...(slug === undefined ? {} : { slug }), ...fieldPart }
}

export function toIssueView(ws: Workspace, issue: Issue): IssueView {
  return {
    code: issue.code,
    severity: issue.severity,
    message: issue.message,
    target: targetOf(ws, issue),
  }
}

export function summarizeProblems(ws: Workspace, limit: number = MAX_ISSUES): ProblemsView {
  const issues = validateWorkspace(ws)
  const sorted = [...issues].sort(
    (a, b) => Number(b.severity === 'error') - Number(a.severity === 'error'),
  )
  const errors = issues.filter((issue) => issue.severity === 'error').length
  return {
    errors,
    warnings: issues.length - errors,
    issues: sorted.slice(0, limit).map((issue) => toIssueView(ws, issue)),
    omitted: Math.max(0, issues.length - limit),
  }
}

export function delegationIssues(ws: Workspace): IssueView[] {
  return validateWorkspace(ws)
    .filter((issue) => issue.code === 'delegation-cycle')
    .map((issue) => toIssueView(ws, issue))
}

export const depthShape = z.object({
  maxChain: z.number(),
  longestChain: z.array(z.string()),
  cycles: z.array(z.array(z.string())),
  byTarget: z.record(
    z.string(),
    z.object({ limit: z.number(), withinLimit: z.boolean(), note: z.string().optional() }),
  ),
})

export function describeDepth(ws: Workspace): z.infer<typeof depthShape> {
  const analysis = analyzeDelegations(ws)
  const slugOf = new Map(ws.agents.map((agent) => [agent.id, agent.slug]))
  const toSlugs = (ids: readonly string[]): string[] => ids.map((id) => slugOf.get(id) ?? id)
  const chains = analysis.roots.map((root) => longestChain(analysis, root))
  const longest = chains.reduce<string[]>(
    (best, chain) => (chain.length > best.length ? chain : best),
    [],
  )
  const maxChain = longest.length > 0 ? longest.length : ws.agents.length > 0 ? 1 : 0
  const limit = ws.exportOptions.maxDepth
  const withinLimit = maxChain <= limit
  const entry = withinLimit
    ? { limit, withinLimit }
    : {
        limit,
        withinLimit,
        note: `The longest chain has ${maxChain} agents and the workflow's maxDepth is ${limit}: the dispatch beyond it is refused at run time. Raise exportOptions.maxDepth (2 to 10) or shorten the chain.`,
      }
  const byTarget = Object.fromEntries(EXPORT_TARGET_IDS.map((target) => [target, entry]))
  return {
    maxChain,
    longestChain: toSlugs(longest),
    cycles: analysis.cycles.map((cycle) => toSlugs(cycle)),
    byTarget,
  }
}
