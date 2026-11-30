import { agentBody } from '../emit/agentBody'
import { agentsBySlug, embeddedProcedures, isPromotedRoot } from '../emit/delegationSection'
import { emitInstructionsFile } from '../emit/instructionsIndex'
import { emitSkillFiles } from '../emit/skillFiles'
import { yamlFrontmatter } from '../emit/yaml'
import type {
  ExportFile,
  ExportPlan,
  ExportTarget,
  PreparedAgent,
  PreparedSkill,
  TargetOutput,
} from '../types'

const SKILLS_DIR = '.agents/skills'
const AGENTS_DIR = '.gemini/agents'
const INSTRUCTIONS_PATH = 'GEMINI.md'

function mention(slug: string): string {
  return slug
}

function skillsWithDescendants(agent: PreparedAgent, plan: ExportPlan): PreparedSkill[] {
  const bySlug = agentsBySlug(plan)
  const all = [
    ...agent.skills,
    ...agent.descendants.flatMap((slug) => bySlug.get(slug)?.skills ?? []),
  ]
  return [...new Map(all.map((skill) => [skill.slug, skill])).values()]
}

function agentFile(agent: PreparedAgent, plan: ExportPlan): ExportFile {
  const body = agentBody(
    agent,
    { skillsDir: SKILLS_DIR, mention },
    {
      sections: [embeddedProcedures(agent, plan)],
      skills: skillsWithDescendants(agent, plan),
    },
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
  const promotedRoots = plan.agents.filter(isPromotedRoot)
  return {
    files: [
      ...plan.agents
        .filter((agent) => !isPromotedRoot(agent))
        .map((agent) => agentFile(agent, plan)),
      ...emitSkillFiles(plan.skills, SKILLS_DIR),
      emitInstructionsFile(plan, INSTRUCTIONS_PATH, SKILLS_DIR, { promotedRoots, mention }),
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
