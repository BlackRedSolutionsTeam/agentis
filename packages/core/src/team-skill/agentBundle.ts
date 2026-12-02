import type { AgentRole, Workspace } from '../types'
import { planTeam, type TeamAgent, type TeamSkill } from './plan'
import {
  agentDocument,
  liveProgressSection,
  skillBody,
  skillPath,
  skillsOfTeamAgent,
  supportPath,
} from './render'
import { byteLength, joinBlocks } from './text'

export type AgentBundleFiles = 'none' | 'index' | 'all' | readonly string[]

export interface AgentBundleFile {
  path: string
  bytes: number
  content?: string
}

export interface AgentBundleSkill {
  slug: string
  name: string
  description: string
  instructions: string
  files: AgentBundleFile[]
}

export interface AgentBundleOptions {
  runId?: string | undefined
}

export interface AgentBundle {
  agent: {
    slug: string
    name: string
    description: string
    instructions: string
    model: string
    tools: string[]
    role: AgentRole
  }
  skills: AgentBundleSkill[]
  missingFiles: string[]
  prompt: string
  chars: number
}

function findTeamAgent(agents: readonly TeamAgent[], ref: string): TeamAgent | undefined {
  const lower = ref.trim().toLowerCase()
  return (
    agents.find((agent) => agent.id === ref) ??
    agents.find((agent) => agent.slug === lower) ??
    agents.find((agent) => agent.name.toLowerCase() === lower)
  )
}

function wantsContent(
  files: AgentBundleFiles,
  skill: string,
  path: string,
  requested: ReadonlySet<string>,
): boolean {
  if (files === 'all') return true
  if (files === 'none' || files === 'index') return false
  return requested.has(`${skill}/${path}`.toLowerCase()) || requested.has(path.toLowerCase())
}

function bundleSkill(
  skill: TeamSkill,
  files: AgentBundleFiles,
  requested: ReadonlySet<string>,
): AgentBundleSkill {
  return {
    slug: skill.slug,
    name: skill.name,
    description: skill.description,
    instructions: skill.instructions,
    files:
      files === 'none'
        ? []
        : skill.files.map((file) => {
            const entry = { path: file.path, bytes: byteLength(file.content) }
            return wantsContent(files, skill.slug, file.path, requested)
              ? { ...entry, content: file.content }
              : entry
          }),
  }
}

function missingOf(files: AgentBundleFiles, skills: readonly TeamSkill[]): string[] {
  if (typeof files === 'string') return []
  const known = new Set(
    skills.flatMap((skill) =>
      skill.files.flatMap((file) => [
        `${skill.slug}/${file.path}`.toLowerCase(),
        file.path.toLowerCase(),
      ]),
    ),
  )
  return [...new Set(files)].filter((path) => !known.has(path.trim().toLowerCase()))
}

function fileBlock(skill: string, file: AgentBundleFile): string {
  return `---\n\n## Arquivo \`${supportPath(skill, file.path)}\`\n\n${file.content ?? ''}`
}

function bundlePrompt(
  agent: TeamAgent,
  plan: ReturnType<typeof planTeam>,
  skills: readonly TeamSkill[],
  bundled: readonly AgentBundleSkill[],
  runId: string | undefined,
): string {
  const loaded = bundled.flatMap((skill) =>
    skill.files
      .filter((file) => file.content !== undefined)
      .map((file) => fileBlock(skill.slug, file)),
  )
  const left = bundled.flatMap((skill) =>
    skill.files
      .filter((file) => file.content === undefined)
      .map((file) => `\`${supportPath(skill.slug, file.path)}\``),
  )
  return joinBlocks(
    agentDocument(agent, plan),
    ...skills.map(
      (skill) => `---\n\n## Arquivo \`${skillPath(skill.slug)}\`\n\n${skillBody(skill)}`,
    ),
    ...loaded,
    left.length === 0
      ? ''
      : `---\n\nArquivos de apoio que não vieram neste prompt: ${left.join(', ')}. Se precisar de um deles, peça a quem coordena o time.`,
    runId === undefined ? '' : `---\n\n${liveProgressSection(agent.slug, runId)}`,
  )
}

export function agentBundle(
  ws: Workspace,
  agentId: string,
  files: AgentBundleFiles = 'index',
  options: AgentBundleOptions = {},
): AgentBundle | null {
  const plan = planTeam(ws)
  const agent = findTeamAgent(plan.agents, agentId)
  if (agent === undefined) return null
  const requested = new Set(
    typeof files === 'string' ? [] : files.map((path) => path.trim().toLowerCase()),
  )
  const skills = skillsOfTeamAgent(agent, plan)
  const bundled = skills.map((skill) => bundleSkill(skill, files, requested))
  const prompt = bundlePrompt(agent, plan, skills, bundled, options.runId)
  return {
    agent: {
      slug: agent.slug,
      name: agent.name,
      description: agent.description,
      instructions: agent.instructions,
      model: agent.model,
      tools: [...agent.tools],
      role: agent.role,
    },
    skills: bundled,
    missingFiles: missingOf(files, skills),
    prompt,
    chars: prompt.length,
  }
}
