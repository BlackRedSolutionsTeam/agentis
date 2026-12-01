import { MCP_SERVER_NAME } from '@agentis/runtime'
import { agentSections } from '../emit/dispatch'
import { emitInstructionsFile } from '../emit/instructionsIndex'
import { emitSkillFiles } from '../emit/skillFiles'
import { joinBlocks, lineCount } from '../emit/text'
import { yamlFrontmatter, type YamlEntry } from '../emit/yaml'
import { entrySkillFiles } from '../team/entrySkills'
import type {
  ExportFile,
  ExportPlan,
  ExportTarget,
  ExportWarning,
  PreparedAgent,
  TargetOutput,
} from '../types'

const SKILLS_DIR = '.claude/skills'
const AGENTS_DIR = '.claude/agents'
const INSTRUCTIONS_PATH = 'CLAUDE.md'
const INSTRUCTIONS_LINES_LIMIT = 200
const BOARD_TOOLS = `mcp__${MCP_SERVER_NAME}__*`

const AGENT_TOOL = /^(?:Agent|Task)(?:\(.*\))?$/

interface ToolsResult {
  tools: string[]
  added: string[]
}

function extendTools(agent: PreparedAgent, plan: ExportPlan): ToolsResult {
  if (agent.tools.length === 0) return { tools: agent.tools, added: [] }
  const added: string[] = []
  const has = (tool: string): boolean => agent.tools.includes(tool)
  const central = plan.hasDelegation && plan.options.delegationMode === 'central'
  if (central && agent.isRoot && !agent.tools.some((tool) => AGENT_TOOL.test(tool))) {
    added.push(`Agent(${agent.reachable.join(', ')})`)
  }
  if (plan.options.board && !has(BOARD_TOOLS)) added.push(BOARD_TOOLS)
  const delegatesBySession =
    plan.hasDelegation && plan.options.delegationMode === 'sessions' && agent.delegates.length > 0
  if (delegatesBySession && !has('Bash')) added.push('Bash')
  return { tools: [...agent.tools, ...added], added }
}

function agentEntries(agent: PreparedAgent, tools: readonly string[], plan: ExportPlan) {
  const entries: YamlEntry[] = [
    ['name', agent.slug],
    ['description', agent.description],
  ]
  const blocked: YamlEntry[] =
    plan.hasDelegation && !agent.isRoot ? [['disallowedTools', 'Agent']] : []
  if (tools.length > 0) entries.push(['tools', tools.join(', ')], ...blocked)
  entries.push(['model', agent.model.length > 0 ? agent.model : 'inherit'])
  if (tools.length === 0) entries.push(...blocked)
  entries.push(['color', agent.color], ['skills', agent.skills.map((skill) => skill.slug)])
  return entries
}

function agentFile(agent: PreparedAgent, plan: ExportPlan): ExportFile {
  const { tools } = extendTools(agent, plan)
  const body = joinBlocks(agent.instructions, ...agentSections(agent, plan, 'claude-code'))
  return {
    path: `${AGENTS_DIR}/${agent.slug}.md`,
    content: yamlFrontmatter(agentEntries(agent, tools, plan), body),
  }
}

function extendedWarnings(plan: ExportPlan): ExportWarning[] {
  return plan.agents.flatMap((agent): ExportWarning[] => {
    const { added } = extendTools(agent, plan)
    if (added.length === 0) return []
    return [
      {
        code: 'tools-extended',
        target: 'claude-code',
        path: `${AGENTS_DIR}/${agent.slug}.md`,
        message: `Claude Code: o agente "${agent.name}" tem ferramentas permitidas e ganhou ${added.map((tool) => `\`${tool}\``).join(', ')} para a delegação e o quadro funcionarem.`,
      },
    ]
  })
}

export function generateClaudeCode(plan: ExportPlan): TargetOutput {
  const instructions = emitInstructionsFile(plan, INSTRUCTIONS_PATH, SKILLS_DIR)
  const warnings: ExportWarning[] = extendedWarnings(plan)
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
      ...entrySkillFiles(plan, SKILLS_DIR),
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
