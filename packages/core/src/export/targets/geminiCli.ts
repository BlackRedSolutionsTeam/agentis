import { agentBody } from '../emit/agentBody'
import { agentSections } from '../emit/dispatch'
import { emitInstructionsFile } from '../emit/instructionsIndex'
import { emitSkillFiles } from '../emit/skillFiles'
import { yamlFrontmatter } from '../emit/yaml'
import { entrySkillFiles } from '../team/entrySkills'
import type { ExportFile, ExportPlan, ExportTarget, PreparedAgent, TargetOutput } from '../types'

const SKILLS_DIR = '.agents/skills'
const AGENTS_DIR = '.gemini/agents'
const INSTRUCTIONS_PATH = 'GEMINI.md'

function mention(slug: string): string {
  return slug
}

function agentFile(agent: PreparedAgent, plan: ExportPlan): ExportFile {
  const body = agentBody(
    agent,
    { skillsDir: SKILLS_DIR, mention },
    { sections: agentSections(agent, plan, 'gemini-cli') },
  )
  return {
    path: `${AGENTS_DIR}/${agent.slug}.md`,
    content: yamlFrontmatter(
      [
        ['name', agent.slug],
        ['description', agent.description],
        ['kind', 'local'],
        ['model', agent.model.length > 0 ? agent.model : 'inherit'],
      ],
      body,
    ),
  }
}

export function generateGeminiCli(plan: ExportPlan): TargetOutput {
  return {
    files: [
      ...plan.agents.map((agent) => agentFile(agent, plan)),
      ...emitSkillFiles(plan.skills, SKILLS_DIR),
      ...entrySkillFiles(plan, SKILLS_DIR),
      emitInstructionsFile(plan, INSTRUCTIONS_PATH, SKILLS_DIR),
    ],
    warnings: [],
  }
}

export const geminiCliTarget: ExportTarget = {
  id: 'gemini-cli',
  label: 'Gemini CLI',
  description: 'Subagentes em .gemini/agents, skills em .agents/skills e GEMINI.md.',
  reads: 'GEMINI.md, .gemini/agents, .agents/skills',
  generate: generateGeminiCli,
}
