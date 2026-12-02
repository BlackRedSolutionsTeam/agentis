import { analyzeDelegations, longestChain, type DelegationAnalysis } from './delegation'
import { normalizeExportOptions } from './exportOptions'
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
  const skills = skillsOfAgent(ws, agent.id)
  const skillCount = skills.length
  const promptChars = skills.reduce(
    (total, skill) => total + skill.instructions.length,
    agent.instructions.length,
  )
  if (promptChars > LIMITS.heavyAgentPromptChars) {
    issues.push({
      code: 'heavy-agent-prompt',
      severity: 'warning',
      message: `O agente "${agent.name}" soma ${promptChars} caracteres entre as instruções dele e as das skills ligadas; acima de ${LIMITS.heavyAgentPromptChars} o sub-agente começa com pouco contexto livre. Enxugue as instruções, mova trechos para arquivos de apoio ou divida o agente.`,
      target,
    })
  }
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
  const agentCount = agentsOfSkill(ws, skill.id).length
  if (agentCount >= LIMITS.largeReferenceAgents) {
    for (const file of skill.files) {
      if (file.content.length <= LIMITS.largeReferenceChars) continue
      issues.push({
        code: 'large-reference',
        severity: 'warning',
        message: `O arquivo "${file.path}" da skill "${skill.name}" tem ${file.content.length} caracteres e vai para ${agentCount} agentes. Divida por seção em arquivos menores para cada agente ler só a parte que usa.`,
        target: { ...target, field: `file:${file.path}` },
      })
    }
  }
  if (agentCount === 0) {
    issues.push({
      code: 'skill-orphan',
      severity: 'warning',
      message: `A skill "${skill.name}" não está ligada a nenhum agente.`,
      target,
    })
  }
  return issues
}

function issuesOfDelegation(ws: Workspace, analysis: DelegationAnalysis): Issue[] {
  const nameOf = new Map(ws.agents.map((agent) => [agent.id, agent.name]))
  const names = (ids: readonly string[]): string[] => ids.map((id) => nameOf.get(id) ?? '')
  const cycles = analysis.cycles.map((members): Issue => ({
    code: 'delegation-cycle',
    severity: 'warning',
    message: `Ciclo: ${[...names(members), names(members)[0] ?? ''].join(' → ')}. Tudo bem: cada agente pode atuar até 2 vezes na cadeia. Diga nas instruções quando parar.`,
    target: { kind: 'agent', id: members[0] ?? '' },
  }))
  return [
    ...cycles,
    ...issuesOfDepth(ws, analysis, names),
    ...issuesOfNesting(ws, analysis),
    ...issuesOfFanIn(ws, analysis, names),
  ]
}

function issuesOfNesting(ws: Workspace, analysis: DelegationAnalysis): Issue[] {
  if (normalizeExportOptions(ws.exportOptions).delegationMode === 'sessions') return []
  return ws.agents
    .filter(
      (agent) =>
        analysis.roles.get(agent.id) === 'subagent' &&
        (analysis.delegates.get(agent.id)?.length ?? 0) > 0,
    )
    .map((agent): Issue => ({
      code: 'nested-delegation',
      severity: 'warning',
      message: `${agent.name}: No Claude Code sub-agentes não disparam outros agentes; mova a delegação para o orquestrador com \`step\`.`,
      target: { kind: 'agent', id: agent.id },
    }))
}

function issuesOfFanIn(
  ws: Workspace,
  analysis: DelegationAnalysis,
  names: (ids: readonly string[]) => string[],
): Issue[] {
  return ws.agents.flatMap((agent): Issue[] => {
    const callers = (analysis.callers.get(agent.id) ?? []).filter(
      (caller) => analysis.roles.get(caller) === 'subagent',
    )
    if (callers.length < LIMITS.fanInCallersWarning) return []
    return [
      {
        code: 'fan-in-conclusion',
        severity: 'warning',
        message: `O agente "${agent.name}" é chamado por ${callers.length} sub-agentes (${names(callers).join(', ')}). Troque por uma etapa do orquestrador: ele delega a "${agent.name}" com \`step\` maior que o dos outros, depois que todos terminarem.`,
        target: { kind: 'agent', id: agent.id },
      },
    ]
  })
}

function issuesOfDepth(
  ws: Workspace,
  analysis: DelegationAnalysis,
  names: (ids: readonly string[]) => string[],
): Issue[] {
  const { maxDepth } = normalizeExportOptions(ws.exportOptions)
  return analysis.roots.flatMap((root): Issue[] => {
    const chain = longestChain(analysis, root)
    const refused = chain[maxDepth]
    if (refused === undefined) return []
    return [
      {
        code: 'delegation-cut',
        severity: 'warning',
        message: `Esta cadeia tem ${chain.length} agentes, mas o máximo é ${maxDepth}: o pedido ao ${names([refused])[0] ?? ''} não será feito. Aumente a profundidade ou encurte a cadeia.`,
        target: { kind: 'agent', id: refused },
      },
    ]
  })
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
            message: 'Crie pelo menos um agente.',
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
