import type { Workspace } from '@agentis/core'
import {
  fitsTeamSkillLimits,
  teamSkillFiles,
  teamSkillNames,
  type TeamSkillFiles,
} from '@agentis/core/team-skill'
import type { McpServer } from '@modelcontextprotocol/server'
import {
  SkillsExtension,
  skillEntry,
  type Skill,
  type SkillSource,
} from '@modelcontextprotocol/server/ext/skills'
import { API_LIMITS, listWorkflowsQuery, type WorkflowSummary } from '../../contract'
import type { McpContext } from '../context'

export const TEAM_SKILLS_BASE_URI = 'skill://'
export const MAX_TEAM_SKILLS = 100
const CACHE_TTL_MS = 60_000
const SKILL_FILE = 'SKILL.md'

interface CatalogItem {
  workflowId: string
  name: string
}

function mimeTypeOf(path: string): string {
  return path.toLowerCase().endsWith('.md') ? 'text/markdown' : 'text/plain'
}

function splitUri(uri: string): { name: string; path: string } | undefined {
  if (!uri.startsWith(TEAM_SKILLS_BASE_URI)) return undefined
  const rest = uri.slice(TEAM_SKILLS_BASE_URI.length)
  const slash = rest.indexOf('/')
  if (slash <= 0) return undefined
  return { name: rest.slice(0, slash), path: decodeURIComponent(rest.slice(slash + 1)) }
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

function createTeamSkillSource(context: McpContext): SkillSource {
  let catalog: Promise<CatalogItem[]> | undefined
  const filesByName = new Map<string, Promise<TeamSkillFiles | null>>()
  const entries = new Map<string, Promise<Skill | undefined>>()

  async function buildCatalog(): Promise<CatalogItem[]> {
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
      return name === undefined ? [] : [{ workflowId: summary.id, name }]
    })
  }

  function catalogItems(): Promise<CatalogItem[]> {
    catalog ??= buildCatalog()
    return catalog
  }

  async function loadFiles(item: CatalogItem): Promise<TeamSkillFiles | null> {
    let workspace: Workspace
    try {
      workspace = (await context.workflows.read(context.principal.userId, item.workflowId))
        .workspace
    } catch {
      return null
    }
    const files = teamSkillFiles(workspace, item.name)
    if (files === null) return null
    if (!fitsTeamSkillLimits(files)) {
      context.logger.warn('Workflow grande demais para virar skill MCP', {
        workflowId: item.workflowId,
      })
      return null
    }
    return files
  }

  async function filesOf(name: string): Promise<TeamSkillFiles | null> {
    const item = (await catalogItems()).find((candidate) => candidate.name === name)
    if (item === undefined) return null
    let pending = filesByName.get(name)
    if (pending === undefined) {
      pending = loadFiles(item)
      filesByName.set(name, pending)
    }
    return pending
  }

  async function buildEntry(name: string): Promise<Skill | undefined> {
    const files = await filesOf(name)
    if (files === null) return undefined
    return skillEntry(name, files, { baseUri: TEAM_SKILLS_BASE_URI })
  }

  function entryOf(name: string): Promise<Skill | undefined> {
    let pending = entries.get(name)
    if (pending === undefined) {
      pending = buildEntry(name)
      entries.set(name, pending)
    }
    return pending
  }

  return {
    async list() {
      const skills: Skill[] = []
      for (const item of await catalogItems()) {
        if (skills.length >= MAX_TEAM_SKILLS) break
        const entry = await entryOf(item.name)
        if (entry !== undefined) skills.push(entry)
      }
      return { skills }
    },
    async get(uri) {
      const parts = splitUri(uri)
      if (parts === undefined || parts.path !== SKILL_FILE) return undefined
      return entryOf(parts.name)
    },
    async read(uri) {
      const parts = splitUri(uri)
      if (parts === undefined) return undefined
      const content = (await filesOf(parts.name))?.[parts.path]
      return content === undefined ? undefined : { text: content, mimeType: mimeTypeOf(parts.path) }
    },
  }
}

export function registerTeamSkills(server: McpServer, context: McpContext): void {
  new SkillsExtension({
    source: createTeamSkillSource(context),
    baseUri: TEAM_SKILLS_BASE_URI,
    cacheHint: { ttlMs: CACHE_TTL_MS, cacheScope: 'private' },
    onWarning: (warning) => {
      context.logger.warn('Aviso nas skills MCP', { path: warning.path, message: warning.message })
    },
  }).attach(server)
}
