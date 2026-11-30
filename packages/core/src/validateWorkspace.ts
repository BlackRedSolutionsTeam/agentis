import {
  analyzeDelegations,
  EXPORT_TARGET_LABEL,
  longestChain,
  targetsExceeded,
  type DelegationAnalysis,
} from './delegation'
import { LIMITS } from './limits'
import { agentsOfSkill, skillsOfAgent } from './ops/queries'
import type { Agent, Issue, Skill, Workspace } from './types'

function countLines(text: string): number {
  return text.length === 0 ? 0 : text.split('\n').length
}

function duplicatedSlugs<T extends { slug: string }>(items: readonly T[]): Set<string> {
  const seen = new Set<string>()
  const duplicated = new Set<string>()
  for (const item of items) {
    if (seen.has(item.slug)) duplicated.add(item.slug)
    seen.add(item.slug)
  }
  return duplicated
}

function issuesOfAgent(ws: Workspace, agent: Agent, duplicated: Set<string>): Issue[] {
  const target = { kind: 'agent', id: agent.id } as const
  const issues: Issue[] = []
  if (agent.description.trim().length === 0) {
    issues.push({
      code: 'description-missing',
      severity: 'error',
      message: `O agente "${agent.name}" precisa de uma descrição.`,
      target: { ...target, field: 'description' },
    })
  }
  if (agent.instructions.trim().length === 0) {
    issues.push({
      code: 'instructions-missing',
      severity: 'error',
      message: `O agente "${agent.name}" precisa de instruções.`,
      target: { ...target, field: 'instructions' },
    })
  }
  if (duplicated.has(agent.slug)) {
    issues.push({
      code: 'slug-duplicated',
      severity: 'error',
      message: `O slug "${agent.slug}" é usado por mais de um agente.`,
      target: { ...target, field: 'slug' },
    })
  }
  const skillCount = skillsOfAgent(ws, agent.id).length
  if (skillCount > LIMITS.skillsPerAgentWarning) {
    issues.push({
      code: 'agent-too-many-skills',
      severity: 'warning',
      message: `O agente "${agent.name}" tem ${skillCount} skills; o Claude Code pré-carrega só as ${LIMITS.skillsPerAgentWarning} primeiras.`,
      target,
    })
  }
  return issues
}

function issuesOfSkill(ws: Workspace, skill: Skill, duplicated: Set<string>): Issue[] {
  const target = { kind: 'skill', id: skill.id } as const
  const issues: Issue[] = []
  if (skill.description.trim().length === 0) {
    issues.push({
      code: 'description-missing',
      severity: 'error',
      message: `A skill "${skill.name}" precisa de uma descrição.`,
      target: { ...target, field: 'description' },
    })
  }
  if (skill.instructions.trim().length === 0) {
    issues.push({
      code: 'instructions-missing',
      severity: 'error',
      message: `A skill "${skill.name}" precisa de instruções.`,
      target: { ...target, field: 'instructions' },
    })
  }
  if (duplicated.has(skill.slug)) {
    issues.push({
      code: 'slug-duplicated',
      severity: 'error',
      message: `O slug "${skill.slug}" é usado por mais de uma skill.`,
      target: { ...target, field: 'slug' },
    })
  }
  const lines = countLines(skill.instructions)
  if (lines > LIMITS.skillLinesWarning) {
    issues.push({
      code: 'skill-too-long',
      severity: 'warning',
      message: `A skill "${skill.name}" tem ${lines} linhas; a recomendação é até ${LIMITS.skillLinesWarning}.`,
      target: { ...target, field: 'instructions' },
    })
  }
  if (agentsOfSkill(ws, skill.id).length === 0) {
    issues.push({
      code: 'skill-orphan',
      severity: 'warning',
      message: `A skill "${skill.name}" não está ligada a nenhum agente.`,
      target,
    })
  }
  return issues
}

function joinNames(names: readonly string[]): string {
  const last = names.at(-1)
  if (last === undefined || names.length === 1) return last ?? ''
  return `${names.slice(0, -1).join(', ')} e ${last}`
}

function chainLabel(names: readonly string[]): string {
  if (names.length <= 6) return names.join(' → ')
  return [...names.slice(0, 3), '…', ...names.slice(-2)].join(' → ')
}

function targetsLabel(chain: number): string {
  const labels = targetsExceeded(chain).map((target) => `do ${EXPORT_TARGET_LABEL[target]}`)
  return joinNames(labels)
}

function issuesOfDelegation(ws: Workspace, analysis: DelegationAnalysis): Issue[] {
  const nameOf = new Map(ws.agents.map((agent) => [agent.id, agent.name]))
  const names = (ids: readonly string[]): string[] => ids.map((id) => nameOf.get(id) ?? '')
  const cycles = analysis.cycles.map((members): Issue => ({
    code: 'delegation-cycle',
    severity: 'warning',
    message: `${joinNames(names(members))} delegam entre si em ciclo. Escreva nas instruções quando parar.`,
    target: { kind: 'agent', id: members[0] ?? '' },
  }))
  const deep = analysis.roots.flatMap((root): Issue[] => {
    const chain = longestChain(analysis, root)
    if (targetsExceeded(chain.length).length === 0) return []
    return [
      {
        code: 'delegation-too-deep',
        severity: 'warning',
        message: `A cadeia ${chainLabel(names(chain))} tem ${chain.length} agentes; passa do limite ${targetsLabel(chain.length)}. Na exportação, os níveis extras viram aproximação.`,
        target: { kind: 'agent', id: root },
      },
    ]
  })
  return [...cycles, ...deep]
}

function issuesOfLimits(ws: Workspace): Issue[] {
  const target = { kind: 'workspace', id: ws.id } as const
  const exceeded: [string, number, number][] = [
    ['agentes', ws.agents.length, LIMITS.agents],
    ['skills', ws.skills.length, LIMITS.skills],
    ['ligações', ws.links.length, LIMITS.links],
    ['delegações', ws.delegations.length, LIMITS.delegations],
  ]
  return exceeded
    .filter(([, count, limit]) => count > limit)
    .map(([label, count, limit]): Issue => ({
      code: 'limit-exceeded',
      severity: 'error',
      message: `O workspace tem ${count} ${label}; o limite é ${limit}.`,
      target,
    }))
}

export function validateWorkspace(ws: Workspace): Issue[] {
  const duplicatedAgents = duplicatedSlugs(ws.agents)
  const duplicatedSkills = duplicatedSlugs(ws.skills)
  const empty: Issue[] =
    ws.agents.length === 0
      ? [
          {
            code: 'workspace-empty',
            severity: 'error',
            message: 'Crie pelo menos um agente para exportar.',
            target: { kind: 'workspace', id: ws.id },
          },
        ]
      : []
  return [
    ...empty,
    ...issuesOfLimits(ws),
    ...ws.agents.flatMap((agent) => issuesOfAgent(ws, agent, duplicatedAgents)),
    ...ws.skills.flatMap((skill) => issuesOfSkill(ws, skill, duplicatedSkills)),
    ...issuesOfDelegation(ws, analyzeDelegations(ws)),
  ]
}

export function hasBlockingIssues(issues: readonly Issue[]): boolean {
  return issues.some((issue) => issue.severity === 'error')
}

export function countIssues(issues: readonly Issue[]): { errors: number; warnings: number } {
  const errors = issues.filter((issue) => issue.severity === 'error').length
  return { errors, warnings: issues.length - errors }
}
