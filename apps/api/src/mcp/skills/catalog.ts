import type { Workspace } from '@agentis/core'
import { teamSkillNames, teamSkillStatus } from '@agentis/core/team-skill'
import { API_LIMITS, listWorkflowsQuery, type WorkflowSummary } from '../../contract'
import type { McpContext } from '../context'

export const MAX_TEAM_SKILLS = 100

export interface CatalogItem {
  workflowId: string
  name: string
  agentCount: number
}

export interface SkillExposure {
  skillName: string | null
  skillPublished: boolean
  skillNote: string | null
}

async function listAll(context: McpContext): Promise<WorkflowSummary[]> {
  const items: WorkflowSummary[] = []
  for (let offset = 0; offset < API_LIMITS.workflowsPerUser; offset += API_LIMITS.listMaxLimit) {
    const page = await context.workflows.list(
      context.principal.userId,
      listWorkflowsQuery.parse({
        sort: 'created',
        order: 'asc',
        limit: API_LIMITS.listMaxLimit,
        offset,
        ...(context.project === null ? {} : { project: context.project.id }),
      }),
    )
    items.push(...page.items)
    if (items.length >= page.total || page.items.length === 0) break
  }
  return items
}

export async function teamSkillCatalog(context: McpContext): Promise<CatalogItem[]> {
  const summaries = await listAll(context)
  const projectNames =
    context.project === null
      ? new Map(
          (await context.projects.list(context.principal.userId)).items.map((item) => [
            item.id,
            item.name,
          ]),
        )
      : new Map<string, string>()
  const names = teamSkillNames(
    summaries.map((summary) => ({
      id: summary.id,
      workflowName: summary.name,
      projectName:
        context.project !== null || summary.projectId === null
          ? null
          : (projectNames.get(summary.projectId) ?? null),
    })),
  )
  return summaries.flatMap((summary) => {
    const name = names.get(summary.id)
    return name === undefined
      ? []
      : [{ workflowId: summary.id, name, agentCount: summary.agentCount }]
  })
}

function outsideProject(context: McpContext): SkillExposure {
  return {
    skillName: null,
    skillPublished: false,
    skillNote: `Not offered on this connection: the X-Agentis-Project header limits the skills to the project "${context.project?.name ?? ''}".`,
  }
}

function omittedNote(omitted: readonly string[]): string | null {
  if (omitted.length === 0) return null
  const listed = omitted.slice(0, 5).join(', ')
  const more = omitted.length > 5 ? ` and ${omitted.length - 5} more` : ''
  return `Published without ${omitted.length} large supporting files (${listed}${more}); the skill tells the model to fetch them with get_agent_bundle "files" or get_skill.`
}

async function publishedRanks(
  context: McpContext,
  catalog: readonly CatalogItem[],
  known: ReadonlyMap<string, Workspace>,
): Promise<Map<string, number>> {
  const withAgents = catalog.filter((item) => item.agentCount > 0)
  if (withAgents.length <= MAX_TEAM_SKILLS) {
    return new Map(withAgents.map((item, index) => [item.workflowId, index]))
  }
  const missing = withAgents.map((item) => item.workflowId).filter((id) => !known.has(id))
  const loaded = await context.workflows.readMany(context.principal.userId, missing)
  const ranks = new Map<string, number>()
  for (const item of withAgents) {
    const workspace = known.get(item.workflowId) ?? loaded.get(item.workflowId)
    if (workspace === undefined || !teamSkillStatus(workspace, item.name).published) continue
    ranks.set(item.workflowId, ranks.size)
  }
  return ranks
}

export async function skillExposures(
  context: McpContext,
  workspaces: ReadonlyMap<string, Workspace>,
): Promise<Map<string, SkillExposure>> {
  const catalog = await teamSkillCatalog(context)
  const byId = new Map(catalog.map((item) => [item.workflowId, item]))
  const ranks = await publishedRanks(context, catalog, workspaces)
  const result = new Map<string, SkillExposure>()
  for (const [id, workspace] of workspaces) {
    const item = byId.get(id)
    if (item === undefined) {
      result.set(id, outsideProject(context))
      continue
    }
    const status = teamSkillStatus(workspace, item.name)
    if (!status.published) {
      result.set(id, { skillName: item.name, skillPublished: false, skillNote: status.reason })
      continue
    }
    const rank = ranks.get(id)
    if (rank === undefined || rank >= MAX_TEAM_SKILLS) {
      result.set(id, {
        skillName: item.name,
        skillPublished: false,
        skillNote: `Only the first ${MAX_TEAM_SKILLS} workflow skills (oldest first) are offered on one connection. Connect with the X-Agentis-Project header of this workflow's project to get it.`,
      })
      continue
    }
    result.set(id, {
      skillName: item.name,
      skillPublished: true,
      skillNote: omittedNote(status.omittedFiles),
    })
  }
  return result
}
