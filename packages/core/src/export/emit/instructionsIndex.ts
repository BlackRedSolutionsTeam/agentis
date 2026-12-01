import { AGENT_ROLE_LABEL } from '../../delegation'
import { startLines } from '../team/protocolText'
import type { ExportFile, ExportPlan, PreparedAgent, PreparedSkill } from '../types'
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
  if (agent.delegates.length > 0) {
    const targets = agent.delegates.map((slug) => {
      const step = agent.delegateSteps[slug]
      return step === undefined ? `\`${slug}\`` : `\`${slug}\` (etapa ${step})`
    })
    lines.push(`  - Delega para: ${targets.join(', ')}`)
  }
  if (agent.callers.length > 0) lines.push(`  - Acionado por: ${slugList(agent.callers)}`)
  return lines
}

function agentLines(agent: PreparedAgent): string[] {
  const skills =
    agent.skills.length > 0
      ? `Skills: ${slugList(agent.skills.map((skill) => skill.slug))}`
      : 'Sem skills ligadas.'
  return [
    `- **${inlineMarkdown(agent.name)}** (\`${agent.slug}\`)${summary(agent.description)}`,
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

function blockLines(plan: ExportPlan, skillsDir: string): string[] {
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
    lines.push('### Agentes', '', ...plan.agents.flatMap(agentLines), '')
  }
  if (plan.skills.length > 0) {
    lines.push(
      '### Skills',
      '',
      ...plan.skills.flatMap((skill) => skillLines(skill, skillsDir)),
      '',
    )
  }
  if (plan.hasDelegation || plan.options.board) lines.push(startLines(plan), '')
  lines.push(INSTRUCTIONS_END)
  return lines
}

export function emitInstructionsFile(
  plan: ExportPlan,
  path: string,
  skillsDir: string,
): ExportFile {
  return { path, content: `${blockLines(plan, skillsDir).join('\n')}\n` }
}
