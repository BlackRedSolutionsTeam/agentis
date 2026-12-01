import { joinBlocks, inlineMarkdown } from '../emit/text'
import { yamlFrontmatter } from '../emit/yaml'
import type { ExportFile, ExportPlan, PreparedAgent } from '../types'
import { boardText, centralDispatchText, sessionDelegationText } from './protocolText'

export const ENTRY_SKILL_PREFIX = 'agentis-'

export function entrySkillSlug(root: string): string {
  return `${ENTRY_SKILL_PREFIX}${root}`
}

function skillsLine(agent: PreparedAgent): string {
  if (agent.skills.length === 0) return ''
  const list = agent.skills.map((skill) => `\`${skill.slug}\``).join(', ')
  return `## Skills deste agente\n\nUse somente estas skills, da pasta de skills da ferramenta: ${list}. Leia o \`SKILL.md\` de cada uma antes de aplicá-la.`
}

function entryDocument(root: PreparedAgent, plan: ExportPlan): string {
  const name = inlineMarkdown(root.name)
  const delegation =
    plan.options.delegationMode === 'sessions'
      ? sessionDelegationText(root, plan)
      : centralDispatchText(root, plan)
  const body = joinBlocks(
    `# ${name} (ponto de entrada)`,
    `Você é a sessão principal e assume o papel de ${name}; as instruções dele estão no fim.`,
    delegation,
    plan.options.board ? boardText() : '',
    `## Instruções de ${name}\n\n${root.instructions}`,
    skillsLine(root),
  )
  return yamlFrontmatter(
    [
      ['name', entrySkillSlug(root.slug)],
      [
        'description',
        `Ponto de entrada do time ${plan.workspaceName}. Você assume o papel de ${root.name} e coordena os sub-agentes. Use para começar uma tarefa com ${root.name}.`,
      ],
    ],
    body,
  )
}

export function entrySkillFiles(plan: ExportPlan, skillsDir: string): ExportFile[] {
  if (!plan.hasDelegation) return []
  return plan.agents
    .filter((agent) => agent.isRoot)
    .map((root) => ({
      path: `${skillsDir}/${entrySkillSlug(root.slug)}/SKILL.md`,
      content: entryDocument(root, plan),
    }))
}
