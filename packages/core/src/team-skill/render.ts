import { LIMITS } from '../limits'
import type { Workspace } from '../types'
import { planTeam, type TeamAgent, type TeamPlan, type TeamSkill } from './plan'
import { byteLength, inlineMarkdown, joinBlocks, yamlFrontmatter } from './text'

export const TEAM_SKILL_LIMITS = {
  fileBytes: 100 * 1024,
  totalBytes: 400 * 1024,
} as const

export type TeamSkillFiles = Record<string, string>

const AGENTS_DIR = 'agents'
const SKILLS_DIR = 'skills'

function agentPath(slug: string): string {
  return `${AGENTS_DIR}/${slug}.md`
}

function skillPath(slug: string): string {
  return `${SKILLS_DIR}/${slug}.md`
}

function supportPath(skill: string, file: string): string {
  return `${SKILLS_DIR}/${skill}/${file}`
}

function summary(name: string, description: string): string {
  return description.length === 0
    ? inlineMarkdown(name)
    : `${inlineMarkdown(name)}: ${inlineMarkdown(description)}`
}

function entryAgents(plan: TeamPlan): TeamAgent[] {
  return plan.agents.filter((agent) => agent.isRoot || agent.role === 'agent')
}

function description(plan: TeamPlan): string {
  const names = plan.agents.map((agent) => agent.name).join(', ')
  const base =
    plan.description.length > 0 ? plan.description : `Time ${plan.name} do Agentis (${names}).`
  const text = `${base} Use para trabalhar com o time ${plan.name}.`
  return text.length <= LIMITS.description ? text : `${text.slice(0, LIMITS.description - 3)}...`
}

function rosterLine(agent: TeamAgent): string {
  const role =
    agent.role === 'orchestrator'
      ? 'orquestrador'
      : agent.role === 'subagent'
        ? 'sub-agente'
        : 'agente'
  return `- \`${agent.slug}\` (${role}, \`${agentPath(agent.slug)}\`): ${summary(agent.name, agent.description)}`
}

function startSection(plan: TeamPlan): string {
  const entries = entryAgents(plan)
  const [only] = entries
  if (entries.length === 1 && only !== undefined) {
    return `## Como começar\n\nAssuma o papel de ${inlineMarkdown(only.name)}: leia \`${agentPath(only.slug)}\` e siga as instruções dele.`
  }
  return [
    '## Como começar',
    '',
    'Escolha pelo pedido do usuário qual destes agentes assume a tarefa, leia o arquivo dele e siga as instruções dele:',
    '',
    ...entries.map(
      (agent) => `- \`${agentPath(agent.slug)}\`: ${summary(agent.name, agent.description)}`,
    ),
  ].join('\n')
}

function mapLine(agent: TeamAgent, plan: TeamPlan): string {
  const targets = agent.delegates.map((slug) => {
    const target = plan.agents.find((candidate) => candidate.slug === slug)
    return target === undefined || target.model.length === 0
      ? `\`${slug}\``
      : `\`${slug}\` (modelo \`${target.model}\`)`
  })
  return `- \`${agent.slug}\` → ${targets.join(', ')}`
}

function delegationSection(plan: TeamPlan): string {
  if (!plan.hasDelegation) return ''
  const readOnly = plan.agents.filter((agent) => !agent.edits).map((agent) => `\`${agent.slug}\``)
  return [
    '## Como delegar',
    '',
    'Só estas delegações são permitidas:',
    '',
    ...plan.agents
      .filter((agent) => agent.delegates.length > 0)
      .map((agent) => mapLine(agent, plan)),
    '',
    'Para acionar um agente, use a ferramenta Agent (`subagent_type: general-purpose`, e o modelo indicado no mapa, se houver). O sub-agente não vê esta conversa nem os arquivos desta skill, então o prompt leva:',
    '',
    '1. O texto inteiro do arquivo do agente (`agents/<slug>.md`).',
    '2. O texto de cada skill listada nesse arquivo e os arquivos de apoio que a tarefa pedir.',
    '3. A tarefa completa: objetivo, arquivos, decisões já tomadas e formato da resposta.',
    '',
    'Sub-agente não aciona outro agente. Se a resposta dele trouxer uma seção "Pedido para <slug>" e esse destino estiver no mapa dele, você aciona o destino em nome dele e devolve o resultado a quem pediu. Pedido fora do mapa: recuse e diga por quê.',
    `Rode em paralelo só agentes que não editam arquivos (${readOnly.length === 0 ? 'nenhum' : readOnly.join(', ')}). Os que editam rodam um de cada vez.`,
    'Não faça você mesmo o trabalho que o mapa dá a outro agente. Ao terminar, responda ao usuário com o resultado consolidado.',
  ].join('\n')
}

function liveSection(workflowId: string): string {
  return [
    '## Painel ao vivo',
    '',
    'O usuário acompanha este time em tempo real na página Ao vivo do Agentis. Se as ferramentas `live_start`, `live_report` e `live_finish` do MCP do Agentis estiverem disponíveis, use-as; se não estiverem ou falharem, siga o trabalho sem elas.',
    '',
    `1. Antes de começar, chame \`live_start\` com \`workflowId: "${workflowId}"\`, um \`title\` curto e o \`goal\` (o pedido do usuário em uma frase). Guarde o \`runId\`.`,
    '2. Sempre que um agente assumir, mudar de etapa ou terminar uma parte, chame `live_report` com o `runId`, o `agent` (slug da lista acima), o `status` (`working`, `waiting`, `done` ou `failed`), a `task` (o que ele faz agora, em uma frase) e, se souber, o `progress` de 0 a 100. Ao delegar, relate o agente acionado como `working` antes de acioná-lo.',
    '   - Vários agentes começando ou terminando juntos (uma rodada em paralelo): uma chamada só, com `agents: [{ agent, status, task, progress }]`.',
    '   - Trabalho de um agente dividido em partes: relate as partes no slug dele, com `progress` proporcional (parte 1 de 2 = 50) e `done` só depois da última. Nunca invente slugs como `agente-1`.',
    '   - `note` é só um comentário seu no diário e não muda nenhum agente na página. Use para resumir uma etapa, nunca no lugar do relato dos agentes.',
    '3. No fim, chame `live_finish` com o `runId`, o `status` (`done`, `failed` ou `cancelled`) e um `summary` de uma ou duas frases.',
    '',
    'Escreva tudo em português, curto e sem dados sensíveis (senhas, tokens, dados pessoais).',
  ].join('\n')
}

function skillDocument(plan: TeamPlan, name: string, workflowId: string): string {
  const body = joinBlocks(
    `# ${inlineMarkdown(plan.name)}`,
    plan.description.length > 0 ? inlineMarkdown(plan.description) : '',
    'Este é um time de agentes do Agentis. Os arquivos citados abaixo fazem parte desta skill, ao lado deste `SKILL.md`.',
    ['## Agentes', '', ...plan.agents.map(rosterLine)].join('\n'),
    startSection(plan),
    delegationSection(plan),
    liveSection(workflowId),
  )
  return yamlFrontmatter(
    [
      ['name', name],
      ['description', description(plan)],
    ],
    body,
  )
}

function skillsOfAgent(agent: TeamAgent, plan: TeamPlan): TeamSkill[] {
  return agent.skills.flatMap((slug) => plan.skills.find((skill) => skill.slug === slug) ?? [])
}

function agentSkillsSection(agent: TeamAgent, plan: TeamPlan): string {
  const skills = skillsOfAgent(agent, plan)
  if (skills.length === 0) return ''
  return [
    '## Skills deste agente',
    '',
    'Leia cada uma antes de aplicá-la e não use outras:',
    '',
    ...skills.map((skill) => {
      const files =
        skill.files.length === 0
          ? ''
          : ` Arquivos de apoio: ${skill.files.map((file) => `\`${supportPath(skill.slug, file.path)}\``).join(', ')}.`
      return `- \`${skillPath(skill.slug)}\`: ${summary(skill.name, skill.description)}.${files}`
    }),
  ].join('\n')
}

function agentDelegatesSection(agent: TeamAgent, plan: TeamPlan): string {
  if (agent.delegates.length === 0) return ''
  return [
    '## Pode pedir trabalho a',
    '',
    ...agent.delegates.map((slug) => {
      const target = plan.agents.find((candidate) => candidate.slug === slug)
      return `- \`${slug}\`: ${target === undefined ? slug : summary(target.name, target.description)}`
    }),
    '',
    'Se você foi acionado como sub-agente e precisa de um deles, termine a resposta com uma seção "Pedido para <slug>" com a tarefa completa. Quem coordena o time aciona o agente e devolve o resultado.',
  ].join('\n')
}

function agentDocument(agent: TeamAgent, plan: TeamPlan): string {
  return joinBlocks(
    `# ${inlineMarkdown(agent.name)}`,
    agent.description.length > 0 ? inlineMarkdown(agent.description) : '',
    agent.instructions,
    agentSkillsSection(agent, plan),
    agentDelegatesSection(agent, plan),
  )
}

function skillBody(skill: TeamSkill): string {
  return joinBlocks(
    `# ${inlineMarkdown(skill.name)}`,
    skill.description.length > 0 ? inlineMarkdown(skill.description) : '',
    skill.instructions,
  )
}

export function teamSkillFiles(workspace: Workspace, name: string): TeamSkillFiles | null {
  const plan = planTeam(workspace)
  if (plan.agents.length === 0) return null
  const files: TeamSkillFiles = { 'SKILL.md': skillDocument(plan, name, workspace.id) }
  for (const agent of plan.agents) files[agentPath(agent.slug)] = agentDocument(agent, plan)
  for (const skill of plan.skills) {
    files[skillPath(skill.slug)] = skillBody(skill)
    for (const file of skill.files) {
      if (file.content.length > 0) files[supportPath(skill.slug, file.path)] = file.content
    }
  }
  return files
}

export function fitsTeamSkillLimits(files: TeamSkillFiles): boolean {
  let total = 0
  for (const content of Object.values(files)) {
    const bytes = byteLength(content)
    if (bytes > TEAM_SKILL_LIMITS.fileBytes) return false
    total += bytes
  }
  return total <= TEAM_SKILL_LIMITS.totalBytes
}
