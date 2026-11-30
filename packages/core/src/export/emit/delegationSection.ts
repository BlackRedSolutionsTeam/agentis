import { DELEGATION_CHAIN_LIMIT } from '../../delegation'
import type { ExportPlan, PreparedAgent } from '../types'
import { inlineMarkdown, joinBlocks, neutralizeMarkers } from './text'

export type DelegationFlavor = 'claude-code' | 'cursor'

const INTROS: Record<DelegationFlavor, string> = {
  'claude-code':
    'Use a ferramenta `Agent` para delegar. Passe tudo o que o subagente precisa saber; ele não vê esta conversa.',
  cursor:
    'Acione cada subagente com a ferramenta `Task`, pelo nome, quando a tarefa pedir. Não faça o trabalho deles.',
}

export function agentsBySlug(plan: ExportPlan): ReadonlyMap<string, PreparedAgent> {
  return new Map(plan.agents.map((agent) => [agent.slug, agent]))
}

function summary(agent: PreparedAgent | undefined): string {
  return agent === undefined || agent.description.length === 0
    ? ''
    : `: ${inlineMarkdown(agent.description)}`
}

export function agentList(slugs: readonly string[], bySlug: ReadonlyMap<string, PreparedAgent>) {
  return slugs.map((slug) => `- \`${slug}\`${summary(bySlug.get(slug))}`).join('\n')
}

function fallbackSection(
  agent: PreparedAgent,
  bySlug: ReadonlyMap<string, PreparedAgent>,
  limit: number,
): string {
  if (agent.role !== 'orchestrator') return ''
  const beyond = agent.descendants.filter((slug) => (bySlug.get(slug)?.level ?? 0) > limit)
  if (beyond.length === 0) return ''
  return [
    '### Se um subagente não conseguir acionar outro',
    '',
    'Esta equipe tem mais camadas do que a ferramenta aciona sozinha. Se um subagente avisar que não pôde acionar um dos agentes abaixo, acione você mesmo, com o pedido que seria dele.',
    '',
    agentList(beyond, bySlug),
  ].join('\n')
}

export function nativeDelegationSection(
  agent: PreparedAgent,
  plan: ExportPlan,
  flavor: DelegationFlavor,
): string {
  if (agent.delegates.length === 0) return ''
  const bySlug = agentsBySlug(plan)
  const limit = DELEGATION_CHAIN_LIMIT[flavor]
  return joinBlocks(
    [
      '## Subagentes que você aciona',
      '',
      INTROS[flavor],
      '',
      agentList(agent.delegates, bySlug),
    ].join('\n'),
    fallbackSection(agent, bySlug, limit),
  )
}

export function codexDelegationSection(agent: PreparedAgent, plan: ExportPlan): string {
  if (agent.delegates.length === 0) return ''
  const bySlug = agentsBySlug(plan)
  if (agent.role === 'orchestrator') {
    const [first] = agent.delegates
    return [
      '## Subagentes que você pode acionar',
      '',
      `Peça cada subagente pelo nome, por exemplo: Have \`${first ?? ''}\` handle this part of the task.`,
      '',
      agentList(agent.descendants, bySlug),
    ].join('\n')
  }
  return [
    '## Quem continua depois de você',
    '',
    'Você não aciona subagentes. Se a tarefa precisar de um destes, termine dizendo qual deve continuar e com que pedido.',
    '',
    agentList(agent.delegates, bySlug),
  ].join('\n')
}

export function isPromotedRoot(agent: PreparedAgent): boolean {
  return agent.role === 'orchestrator'
}

export function embeddedProcedures(agent: PreparedAgent, plan: ExportPlan): string {
  if (agent.descendants.length === 0) return ''
  const bySlug = agentsBySlug(plan)
  const blocks = agent.descendants.flatMap((slug) => {
    const descendant = bySlug.get(slug)
    if (descendant === undefined) return []
    return [
      joinBlocks(
        `### ${inlineMarkdown(descendant.name)} (\`${descendant.slug}\`)`,
        descendant.description.length === 0 ? '' : inlineMarkdown(descendant.description),
        descendant.instructions,
      ),
    ]
  })
  return joinBlocks(
    '## Procedimentos incorporados',
    'No Gemini CLI um subagente não aciona outro; siga você mesmo:',
    ...blocks,
  )
}

export function mainSessionSection(
  agent: PreparedAgent,
  plan: ExportPlan,
  skillsBlock: string,
): string {
  const bySlug = agentsBySlug(plan)
  return joinBlocks(
    `### Sessão principal: ${inlineMarkdown(agent.name)} (\`${agent.slug}\`)`,
    agent.description.length === 0 ? '' : inlineMarkdown(agent.description),
    'Quando a tarefa for esta, siga as instruções abaixo e acione os subagentes pelo nome.',
    neutralizeMarkers(agent.instructions),
    ['#### Subagentes', '', agentList(agent.delegates, bySlug)].join('\n'),
    skillsBlock,
  )
}
