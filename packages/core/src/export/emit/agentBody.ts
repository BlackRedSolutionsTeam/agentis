import type { PreparedAgent, PreparedSkill } from '../types'
import { inlineMarkdown, joinBlocks } from './text'

export interface SkillsSectionOptions {
  skillsDir: string
  mention: (slug: string) => string
}

function skillItem(skill: PreparedSkill, options: SkillsSectionOptions): string {
  const location = `${options.skillsDir}/${skill.slug}/SKILL.md`
  const summary = skill.description.length > 0 ? `: ${inlineMarkdown(skill.description)}` : ''
  return `- \`${options.mention(skill.slug)}\` (\`${location}\`)${summary}`
}

export function skillsSection(
  skills: readonly PreparedSkill[],
  options: SkillsSectionOptions,
  heading = '## Skills deste agente',
): string {
  if (skills.length === 0) return ''
  return [
    heading,
    '',
    'Use somente as skills abaixo. Leia o `SKILL.md` de cada uma antes de aplicá-la e ignore as outras skills do projeto.',
    '',
    ...skills.map((skill) => skillItem(skill, options)),
  ].join('\n')
}

export interface AgentBodyExtras {
  sections?: readonly string[]
  skills?: readonly PreparedSkill[]
}

export function agentBody(
  agent: PreparedAgent,
  options: SkillsSectionOptions,
  extras: AgentBodyExtras = {},
): string {
  return joinBlocks(
    agent.instructions,
    ...(extras.sections ?? []),
    skillsSection(extras.skills ?? agent.skills, options),
  )
}
