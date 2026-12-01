import { skillsSection } from '../emit/agentBody'
import { agentSections } from '../emit/dispatch'
import { emitInstructionsFile } from '../emit/instructionsIndex'
import { emitSkillFiles } from '../emit/skillFiles'
import { entrySkillFiles } from '../team/entrySkills'
import { byteLength, joinBlocks } from '../emit/text'
import { tomlDocument, tomlMultiline, tomlString, type TomlEntry } from '../emit/toml'
import type { ExportFile, ExportPlan, ExportTarget, PreparedAgent, TargetOutput } from '../types'

const SKILLS_DIR = '.agents/skills'
const AGENTS_DIR = '.codex/agents'
const INSTRUCTIONS_PATH = 'AGENTS.md'
const INSTRUCTIONS_BYTES_LIMIT = 32 * 1024
const SKILL_LIST_CHARS_LIMIT = 8000

function mention(slug: string): string {
  return `$${slug}`
}

function agentEntries(agent: PreparedAgent, plan: ExportPlan): TomlEntry[] {
  const instructions = joinBlocks(
    agent.instructions,
    ...agentSections(agent, plan, 'codex'),
    skillsSection(agent.skills, { skillsDir: SKILLS_DIR, mention }),
  )
  const entries: TomlEntry[] = [
    ['name', tomlString(agent.slug)],
    ['description', tomlString(agent.description)],
  ]
  if (agent.model.length > 0 && agent.model !== 'inherit')
    entries.push(['model', tomlString(agent.model)])
  entries.push(['developer_instructions', tomlMultiline(instructions)])
  return entries
}

function agentFile(agent: PreparedAgent, plan: ExportPlan): ExportFile {
  return {
    path: `${AGENTS_DIR}/${agent.slug}.toml`,
    content: tomlDocument(agentEntries(agent, plan)),
  }
}

function skillListSize(plan: ExportPlan): number {
  return plan.skills.reduce((sum, skill) => sum + skill.slug.length + skill.description.length, 0)
}

export function generateCodex(plan: ExportPlan): TargetOutput {
  const instructions = emitInstructionsFile(plan, INSTRUCTIONS_PATH, SKILLS_DIR)
  const warnings: TargetOutput['warnings'] = []
  if (byteLength(instructions.content) > INSTRUCTIONS_BYTES_LIMIT) {
    warnings.push({
      code: 'size-limit',
      message: `O ${INSTRUCTIONS_PATH} passa de 32 KiB; o Codex corta o que passar de project_doc_max_bytes.`,
      path: INSTRUCTIONS_PATH,
    })
  }
  if (skillListSize(plan) > SKILL_LIST_CHARS_LIMIT) {
    warnings.push({
      code: 'size-limit',
      message:
        'As descrições das skills somam mais de 8.000 caracteres; o Codex encurta as descrições que passarem do orçamento da lista de skills.',
      path: SKILLS_DIR,
    })
  }
  return {
    files: [
      ...plan.agents.map((agent) => agentFile(agent, plan)),
      ...emitSkillFiles(plan.skills, SKILLS_DIR),
      ...entrySkillFiles(plan, SKILLS_DIR),
      instructions,
    ],
    warnings,
  }
}

export const codexTarget: ExportTarget = {
  id: 'codex',
  label: 'Codex + AGENTS.md',
  description:
    'Subagentes em TOML, skills em .agents/skills e AGENTS.md (lido também por outras ferramentas).',
  reads: 'AGENTS.md, .codex/agents/*.toml, .agents/skills',
  generate: generateCodex,
}
