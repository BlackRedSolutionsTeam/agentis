import { nativeDelegationSection } from '../emit/delegationSection'
import { emitInstructionsFile } from '../emit/instructionsIndex'
import { emitSkillFiles } from '../emit/skillFiles'
import { joinBlocks, lineCount } from '../emit/text'
import { yamlFrontmatter, type YamlEntry } from '../emit/yaml'
import type { ExportFile, ExportPlan, ExportTarget, PreparedAgent, TargetOutput } from '../types'

const SKILLS_DIR = '.claude/skills'
const AGENTS_DIR = '.claude/agents'
const INSTRUCTIONS_PATH = 'CLAUDE.md'
const INSTRUCTIONS_LINES_LIMIT = 200

const AGENT_TOOL = /^(?:Agent|Task)(?:\(.*\))?$/

function toolsOf(agent: PreparedAgent): string[] {
  if (agent.tools.length === 0 || agent.delegates.length === 0) return agent.tools
  return agent.tools.some((tool) => AGENT_TOOL.test(tool)) ? agent.tools : [...agent.tools, 'Agent']
}

function agentEntries(agent: PreparedAgent): YamlEntry[] {
  const entries: YamlEntry[] = [
    ['name', agent.slug],
    ['description', agent.description],
  ]
  const tools = toolsOf(agent)
  if (tools.length > 0) entries.push(['tools', tools.join(', ')])
  entries.push(['model', agent.model.length > 0 ? agent.model : 'inherit'], ['color', agent.color])
  entries.push(['skills', agent.skills.map((skill) => skill.slug)])
  return entries
}

function agentFile(agent: PreparedAgent, plan: ExportPlan): ExportFile {
  const body = joinBlocks(agent.instructions, nativeDelegationSection(agent, plan, 'claude-code'))
  return {
    path: `${AGENTS_DIR}/${agent.slug}.md`,
    content: yamlFrontmatter(agentEntries(agent), body),
  }
}

export function generateClaudeCode(plan: ExportPlan): TargetOutput {
  const instructions = emitInstructionsFile(plan, INSTRUCTIONS_PATH, SKILLS_DIR)
  const warnings: TargetOutput['warnings'] = []
  if (lineCount(instructions.content) > INSTRUCTIONS_LINES_LIMIT) {
    warnings.push({
      code: 'size-limit',
      message: `O ${INSTRUCTIONS_PATH} passa de ${INSTRUCTIONS_LINES_LIMIT} linhas; o Claude Code recomenda arquivos menores.`,
      path: INSTRUCTIONS_PATH,
    })
  }
  return {
    files: [
      ...plan.agents.map((agent) => agentFile(agent, plan)),
      ...emitSkillFiles(plan.skills, SKILLS_DIR),
      instructions,
    ],
    warnings,
  }
}

export const claudeCodeTarget: ExportTarget = {
  id: 'claude-code',
  label: 'Claude Code',
  description: 'Subagentes com skills pré-carregadas, skills e CLAUDE.md.',
  reads: 'CLAUDE.md, .claude/agents, .claude/skills',
  generate: generateClaudeCode,
}
