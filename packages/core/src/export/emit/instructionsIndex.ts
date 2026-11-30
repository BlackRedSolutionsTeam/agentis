import { AGENT_ROLE_LABEL } from '../../delegation'
import type { ExportFile, ExportPlan, PreparedAgent, PreparedSkill } from '../types'
import { skillsSection } from './agentBody'
import { mainSessionSection } from './delegationSection'
import { inlineMarkdown } from './text'

export const INSTRUCTIONS_BEGIN = '<!-- agentis:begin -->'
export const INSTRUCTIONS_END = '<!-- agentis:end -->'

function slugList(slugs: readonly string[]): string {
  return slugs.map((slug) => `\`${slug}\``).join(', ')
}

function summary(description: string): string {
  return description.length > 0 ? `: ${inlineMarkdown(description)}` : ''
}

function delegationLines(agent: PreparedAgent): string[] {
  if (agent.role === 'agent') return []
  const lines = [`  - Papel: ${AGENT_ROLE_LABEL[agent.role]}`]
  if (agent.delegates.length > 0) lines.push(`  - Delega para: ${slugList(agent.delegates)}`)
  if (agent.callers.length > 0) lines.push(`  - Acionado por: ${slugList(agent.callers)}`)
  return lines
}

function agentLines(agent: PreparedAgent, promoted: ReadonlySet<string>): string[] {
  const skills =
    agent.skills.length > 0
      ? `Skills: ${slugList(agent.skills.map((skill) => skill.slug))}`
      : 'Sem skills ligadas.'
  const marker = promoted.has(agent.slug) ? ' (sessão principal)' : ''
  return [
    `- **${inlineMarkdown(agent.name)}** (\`${agent.slug}\`)${marker}${summary(agent.description)}`,
    `  - ${skills}`,
    ...delegationLines(agent),
  ]
}

function skillLines(skill: PreparedSkill, skillsDir: string): string[] {
  const users =
    skill.agentSlugs.length > 0
      ? `Usada por: ${slugList(skill.agentSlugs)}`
      : 'Nenhum agente ligado.'
  return [
    `- **${inlineMarkdown(skill.name)}** (\`${skill.slug}\`)${summary(skill.description)}`,
    `  - Arquivo: \`${skillsDir}/${skill.slug}/SKILL.md\``,
    `  - ${users}`,
  ]
}

export interface IndexOptions {
  promotedRoots?: readonly PreparedAgent[]
  mention?: (slug: string) => string
}

function blockLines(plan: ExportPlan, skillsDir: string, options: IndexOptions): string[] {
  const promotedRoots = options.promotedRoots ?? []
  const promoted = new Set(promotedRoots.map((agent) => agent.slug))
  const lines = [
    INSTRUCTIONS_BEGIN,
    '',
    `## Agentes e skills: ${inlineMarkdown(plan.workspaceName)}`,
    '',
  ]
  if (plan.workspaceDescription.length > 0) {
    lines.push(inlineMarkdown(plan.workspaceDescription), '')
  }
  lines.push(
    'Gerado pelo Agentis. Este bloco é substituído a cada exportação; escreva fora dele.',
    '',
  )
  if (plan.agents.length > 0) {
    lines.push(
      '### Agentes',
      '',
      ...plan.agents.flatMap((agent) => agentLines(agent, promoted)),
      '',
    )
  }
  if (plan.skills.length > 0) {
    lines.push(
      '### Skills',
      '',
      ...plan.skills.flatMap((skill) => skillLines(skill, skillsDir)),
      '',
    )
  }
  const mention = options.mention ?? ((slug: string): string => slug)
  for (const root of promotedRoots) {
    const skillsBlock = skillsSection(root.skills, { skillsDir, mention }, '#### Skills')
    lines.push(...mainSessionSection(root, plan, skillsBlock).trimEnd().split('\n'), '')
  }
  lines.push(INSTRUCTIONS_END)
  return lines
}

export function emitInstructionsFile(
  plan: ExportPlan,
  path: string,
  skillsDir: string,
  options: IndexOptions = {},
): ExportFile {
  return { path, content: `${blockLines(plan, skillsDir, options).join('\n')}\n` }
}
