import { PERSONAS_DIR } from '@agentis/runtime'
import { skillsSection } from '../emit/agentBody'
import { inlineMarkdown, joinBlocks } from '../emit/text'
import type { ExportFile, ExportPlan, PreparedAgent } from '../types'
import { boardText, sessionDelegationText } from './protocolText'

function personaDocument(agent: PreparedAgent, plan: ExportPlan, skillsDir: string): string {
  return joinBlocks(
    `# ${inlineMarkdown(agent.name)} (${agent.slug})`,
    agent.description.length === 0 ? '' : inlineMarkdown(agent.description),
    `## Instruções\n\n${agent.instructions}`,
    sessionDelegationText(agent, plan),
    plan.options.board ? boardText() : '',
    skillsSection(agent.skills, { skillsDir, mention: (slug) => slug }),
  )
}

export function personaFiles(plan: ExportPlan, skillsDir: string): ExportFile[] {
  if (!plan.hasDelegation || plan.options.delegationMode !== 'sessions') return []
  return plan.agents.map((agent) => ({
    path: `${PERSONAS_DIR}/${agent.slug}.md`,
    content: personaDocument(agent, plan, skillsDir),
  }))
}
