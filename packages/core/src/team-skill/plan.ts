import { analyzeDelegations } from '../delegation'
import { validateFilePath } from '../fieldRules'
import { skillsOfAgent } from '../ops/queries'
import { isValidSlug, slugify, uniqueSlug } from '../slug'
import type { AgentRole, Skill, Workspace } from '../types'
import { cleanLine, cleanText, withFinalNewline } from './text'

const EDITING_TOOLS = new Set(['Edit', 'Write', 'MultiEdit', 'NotebookEdit', 'Bash'])

export interface TeamFile {
  path: string
  content: string
}

export interface TeamSkill {
  slug: string
  name: string
  description: string
  instructions: string
  files: TeamFile[]
}

export interface TeamAgent {
  id: string
  slug: string
  name: string
  description: string
  instructions: string
  model: string
  tools: string[]
  role: AgentRole
  isRoot: boolean
  edits: boolean
  skills: string[]
  delegates: string[]
}

export interface TeamPlan {
  name: string
  description: string
  agents: TeamAgent[]
  skills: TeamSkill[]
  hasDelegation: boolean
}

function resolveSlugs(
  items: readonly { id: string; slug: string; name: string }[],
  fallback: string,
): Map<string, string> {
  const resolved = new Map<string, string>()
  const taken = new Set<string>()
  for (const item of items) {
    const base = isValidSlug(item.slug) ? item.slug : slugify(item.name, fallback)
    const slug = uniqueSlug(base, taken)
    taken.add(slug)
    resolved.set(item.id, slug)
  }
  return resolved
}

function supportFiles(skill: Skill): TeamFile[] {
  const seen = new Set<string>()
  const valid = skill.files.filter((file) => {
    const key = file.path.toLowerCase()
    if (!validateFilePath(file.path).ok || seen.has(key)) return false
    seen.add(key)
    return true
  })
  const paths = valid.map((file) => file.path.toLowerCase())
  return valid
    .filter((file) => !paths.some((other) => other.startsWith(`${file.path.toLowerCase()}/`)))
    .map((file) => ({ path: file.path, content: withFinalNewline(file.content) }))
}

function editsFiles(tools: readonly string[]): boolean {
  return tools.length === 0 || tools.some((tool) => EDITING_TOOLS.has(tool))
}

export function entryAgents(plan: TeamPlan): TeamAgent[] {
  return plan.agents.filter((agent) => agent.isRoot || agent.role === 'agent')
}

export function planTeam(workspace: Workspace): TeamPlan {
  const skillSlugs = resolveSlugs(workspace.skills, 'skill')
  const agentSlugs = resolveSlugs(workspace.agents, 'agente')
  const slugOfAgent = (id: string): string => agentSlugs.get(id) ?? id
  const analysis = analyzeDelegations(workspace)

  const skills = workspace.skills.map((skill) => ({
    slug: skillSlugs.get(skill.id) ?? skill.slug,
    name: cleanLine(skill.name),
    description: cleanLine(skill.description),
    instructions: cleanText(skill.instructions),
    files: supportFiles(skill),
  }))

  const agents = workspace.agents.map((agent) => ({
    id: agent.id,
    slug: slugOfAgent(agent.id),
    name: cleanLine(agent.name),
    description: cleanLine(agent.description),
    instructions: cleanText(agent.instructions),
    model: cleanLine(agent.model),
    role: analysis.roles.get(agent.id) ?? 'agent',
    isRoot: analysis.roots.includes(agent.id),
    tools: agent.tools.map(cleanLine).filter((tool) => tool.length > 0),
    edits: editsFiles(agent.tools.map(cleanLine).filter((tool) => tool.length > 0)),
    skills: [
      ...new Set(
        skillsOfAgent(workspace, agent.id).map((skill) => skillSlugs.get(skill.id) ?? skill.slug),
      ),
    ],
    delegates: (analysis.delegates.get(agent.id) ?? []).map(slugOfAgent),
  }))

  return {
    name: cleanLine(workspace.name),
    description: cleanLine(workspace.description),
    agents,
    skills,
    hasDelegation: agents.some((agent) => agent.delegates.length > 0),
  }
}
