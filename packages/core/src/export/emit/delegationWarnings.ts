import { DELEGATION_CHAIN_LIMIT, EXPORT_TARGET_LABEL } from '../../delegation'
import type { ExportTargetId } from '../../types'
import type { ExportPlan, ExportTarget, ExportWarning, PlanChain } from '../types'
import { agentsBySlug } from './delegationSection'

function slugs(list: readonly string[]): string {
  return list.map((slug) => `\`${slug}\``).join(', ')
}

function approximation(target: ExportTargetId, chain: PlanChain, limit: number): string {
  const beyond = chain.path.slice(limit)
  switch (target) {
    case 'claude-code':
      return `O orquestrador \`${chain.root}\` ganhou a instrução de acionar ${slugs(beyond)} ele mesmo. Rodar \`claude --agent ${chain.root}\` soma uma camada.`
    case 'cursor':
      return `O orquestrador \`${chain.root}\` ganhou a instrução de acionar ${slugs(beyond)} ele mesmo.`
    case 'codex':
      return `O orquestrador \`${chain.root}\` recebeu a lista achatada de todos os descendentes; ajustar \`[agents] max_depth\` é suposição.`
    case 'gemini-cli':
      return beyond.length === 1
        ? `${slugs(beyond)} saiu como arquivo próprio e também foi incorporado, como procedimento, ao agente que o aciona.`
        : `${slugs(beyond)} saíram como arquivo próprio e também foram incorporados, como procedimento, ao agente que os aciona.`
  }
}

function depthWarnings(plan: ExportPlan, target: ExportTargetId): ExportWarning[] {
  const limit = DELEGATION_CHAIN_LIMIT[target]
  return plan.delegation.chains
    .filter((chain) => chain.path.length > limit)
    .map((chain) => ({
      code: 'delegation-depth',
      target,
      message: `${EXPORT_TARGET_LABEL[target]}: a cadeia ${chain.path.join(' → ')} tem ${chain.path.length} agentes e a ferramenta aciona até ${limit}. ${approximation(target, chain, limit)}`,
    }))
}

function adaptedWarnings(plan: ExportPlan, target: ExportTargetId): ExportWarning[] {
  if (target === 'codex') {
    const delegates = plan.agents.some((agent) => agent.delegates.length > 0)
    return delegates
      ? [
          {
            code: 'delegation-adapted',
            target,
            message:
              'Codex: o aninhamento de subagentes não está confirmado na documentação. A lista de todos os descendentes ficou achatada no orquestrador e cada subagente que delega diz quem continua depois dele.',
          },
        ]
      : []
  }
  if (target === 'gemini-cli') {
    const bySlug = agentsBySlug(plan)
    const promoted = plan.agents
      .filter((agent) => agent.role === 'orchestrator')
      .map((agent): ExportWarning => ({
        code: 'delegation-adapted',
        target,
        message: `Gemini CLI: o orquestrador \`${agent.slug}\` virou a sessão principal no GEMINI.md, porque na CLI um subagente não aciona outro. Os subagentes dele continuam em .gemini/agents.`,
      }))
    const cycles = plan.delegation.cycles.map((members): ExportWarning => ({
      code: 'delegation-adapted',
      target,
      message: `Gemini CLI: ${slugs(members.filter((slug) => bySlug.has(slug)))} delegam entre si em ciclo; cada um recebeu os procedimentos dos outros incorporados, sem acioná-los.`,
    }))
    return [...promoted, ...cycles]
  }
  return []
}

export function delegationWarnings(
  plan: ExportPlan,
  targets: readonly ExportTarget[],
): ExportWarning[] {
  return targets.flatMap((target) => [
    ...adaptedWarnings(plan, target.id),
    ...depthWarnings(plan, target.id),
  ])
}
