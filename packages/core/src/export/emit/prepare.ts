import { normalizeExportOptions } from '../../exportOptions'
import { validateFilePath } from '../../fieldRules'
import { LIMITS } from '../../limits'
import {
  analyzeDelegations,
  delegationStepOf,
  descendantsOf,
  longestChain,
  reachableFrom,
  type DelegationAnalysis,
} from '../../delegation'
import { skillsOfAgent } from '../../ops/queries'
import { isValidSlug, slugify, uniqueSlug } from '../../slug'
import type { Agent, Skill, SkillFile, Workspace } from '../../types'
import type { ExportFile, ExportPlan, ExportWarning, PreparedAgent, PreparedSkill } from '../types'
import { isSafeExportPath } from './mergeFiles'
import { cleanLine, cleanText, withFinalNewline } from './text'

const WIDEST_SKILLS_ROOT = '.claude/skills'
const RESERVED_SLUG = /^(?:synced|anthropic-skills.*|agentis-.*|con|prn|aux|nul|com[1-9]|lpt[1-9])$/
const EDITING_TOOLS = new Set(['Edit', 'Write', 'MultiEdit', 'NotebookEdit', 'Bash'])

function editsFiles(tools: readonly string[]): boolean {
  return tools.length === 0 || tools.some((tool) => EDITING_TOOLS.has(tool))
}

export function reservedFree(slug: string): string {
  if (!RESERVED_SLUG.test(slug)) return slug
  return `app-${slug}`.slice(0, LIMITS.slug).replace(/-+$/g, '')
}

function baseSlug(slug: string, name: string, fallback: string): string {
  const candidate = isValidSlug(slug) ? slug : slugify(slug, slugify(name, fallback))
  return reservedFree(candidate)
}

function resolveSlugs(
  items: readonly { id: string; slug: string; name: string }[],
  fallback: string,
  label: string,
  warnings: ExportWarning[],
): Map<string, string> {
  const resolved = new Map<string, string>()
  const taken = new Set<string>()
  for (const item of items) {
    const slug = uniqueSlug(baseSlug(item.slug, item.name, fallback), taken)
    taken.add(slug)
    resolved.set(item.id, slug)
    if (slug !== item.slug) {
      warnings.push({
        code: 'slug-renamed',
        message: `O slug "${item.slug}" ${label} "${cleanLine(item.name)}" virou "${slug}" na exportação.`,
      })
    }
  }
  return resolved
}

function isDirectoryOfAnother(path: string, paths: readonly string[]): boolean {
  return paths.some((other) => other.startsWith(`${path}/`))
}

function supportFiles(skill: Skill, slug: string, warnings: ExportWarning[]): ExportFile[] {
  const seen = new Set<string>()
  const valid: SkillFile[] = []
  for (const file of skill.files) {
    const key = file.path.toLowerCase()
    const finalPath = `${WIDEST_SKILLS_ROOT}/${slug}/${file.path}`
    if (!validateFilePath(file.path).ok || !isSafeExportPath(finalPath) || seen.has(key)) {
      warnings.push({
        code: 'file-skipped',
        message: `O arquivo "${file.path}" da skill "${slug}" tem caminho inválido, longo demais ou repetido e ficou fora da exportação.`,
        path: `${slug}/${file.path}`,
      })
      continue
    }
    seen.add(key)
    valid.push(file)
  }
  const paths = valid.map((file) => file.path.toLowerCase())
  return valid
    .filter((file) => {
      if (!isDirectoryOfAnother(file.path.toLowerCase(), paths)) return true
      warnings.push({
        code: 'file-skipped',
        message: `O arquivo "${file.path}" da skill "${slug}" coincide com uma pasta de outro arquivo e ficou fora da exportação.`,
        path: `${slug}/${file.path}`,
      })
      return false
    })
    .map((file) => ({ path: file.path, content: withFinalNewline(file.content) }))
}

function prepareSkill(skill: Skill, slug: string, warnings: ExportWarning[]): PreparedSkill {
  return {
    slug,
    name: cleanLine(skill.name),
    description: cleanLine(skill.description),
    instructions: cleanText(skill.instructions),
    files: supportFiles(skill, slug, warnings),
    agentSlugs: [],
  }
}

function prepareAgent(
  workspace: Workspace,
  agent: Agent,
  slug: string,
  skillsById: ReadonlyMap<string, PreparedSkill>,
  analysis: DelegationAnalysis,
  slugOf: (id: string) => string,
): PreparedAgent {
  const linked = skillsOfAgent(workspace, agent.id).flatMap(
    (skill) => skillsById.get(skill.id) ?? [],
  )
  const skills = [...new Set(linked)]
  const tools = agent.tools.map(cleanLine).filter((tool) => tool.length > 0)
  return {
    slug,
    name: cleanLine(agent.name),
    description: cleanLine(agent.description),
    instructions: cleanText(agent.instructions),
    model: cleanLine(agent.model),
    tools,
    color: agent.color,
    skills,
    role: analysis.roles.get(agent.id) ?? 'agent',
    delegates: (analysis.delegates.get(agent.id) ?? []).map(slugOf),
    delegateSteps: Object.fromEntries(
      (analysis.delegates.get(agent.id) ?? []).flatMap((id) => {
        const step = delegationStepOf(analysis, agent.id, id)
        return step === undefined ? [] : [[slugOf(id), step]]
      }),
    ),
    callers: (analysis.callers.get(agent.id) ?? []).map(slugOf),
    descendants: descendantsOf(analysis, agent.id).map(slugOf),
    height: analysis.height.get(agent.id) ?? 1,
    level: analysis.level.get(agent.id) ?? 1,
    inCycle: analysis.inCycle.has(agent.id),
    isRoot: analysis.roots.includes(agent.id),
    reachable: reachableFrom(analysis, agent.id).map(slugOf),
    edits: editsFiles(tools),
  }
}

export function prepareExport(workspace: Workspace): ExportPlan {
  const warnings: ExportWarning[] = []
  const skillSlugs = resolveSlugs(workspace.skills, 'skill', 'da skill', warnings)
  const agentSlugs = resolveSlugs(workspace.agents, 'agente', 'do agente', warnings)

  const skillsById = new Map<string, PreparedSkill>()
  for (const skill of workspace.skills) {
    const slug = skillSlugs.get(skill.id) ?? skill.slug
    skillsById.set(skill.id, prepareSkill(skill, slug, warnings))
  }

  const analysis = analyzeDelegations(workspace)
  const slugOf = (id: string): string => agentSlugs.get(id) ?? id
  const agents = workspace.agents.map((agent) =>
    prepareAgent(workspace, agent, slugOf(agent.id), skillsById, analysis, slugOf),
  )
  for (const agent of agents) {
    for (const skill of agent.skills) skill.agentSlugs.push(agent.slug)
  }

  return {
    workspaceName: cleanLine(workspace.name),
    workspaceDescription: cleanLine(workspace.description),
    agents,
    skills: [...skillsById.values()],
    options: normalizeExportOptions(workspace.exportOptions),
    roots: analysis.roots.map(slugOf),
    hasDelegation: analysis.delegates.size > 0,
    delegation: {
      cycles: analysis.cycles.map((members) => members.map(slugOf)),
      chains: analysis.roots.map((root) => ({
        root: slugOf(root),
        path: longestChain(analysis, root).map(slugOf),
      })),
    },
    warnings,
  }
}
