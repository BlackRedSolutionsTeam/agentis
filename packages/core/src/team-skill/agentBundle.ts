import { z } from 'zod'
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

export const AGENT_BUNDLE_VAR_LIMITS = {
  keys: 30,
  value: 2000,
} as const

export const AGENT_BUNDLE_VAR_PATTERN = /^[A-Za-z][A-Za-z0-9_-]{0,39}$/

export const agentBundleVarsSchema = z
  .record(z.string().regex(AGENT_BUNDLE_VAR_PATTERN), z.string().max(AGENT_BUNDLE_VAR_LIMITS.value))
  .refine((vars) => Object.keys(vars).length <= AGENT_BUNDLE_VAR_LIMITS.keys, {
    message: `At most ${AGENT_BUNDLE_VAR_LIMITS.keys} keys.`,
  })

export type AgentBundleVars = Readonly<Record<string, string>>

export interface AgentBundleOptions {
  runId?: string | undefined
  vars?: AgentBundleVars | undefined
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
  unresolvedVars: string[]
  missingInputs: string[]
  prompt: string
  chars: number
}

const PLACEHOLDER = /\{\{\s*([A-Za-z][A-Za-z0-9_-]{0,39})\s*\}\}/g

function fillVars(text: string, vars: AgentBundleVars | undefined): string {
  if (vars === undefined) return text
  return text.replace(PLACEHOLDER, (match, key: string) =>
    Object.hasOwn(vars, key) ? (vars[key] ?? match) : match,
  )
}

function placeholdersOf(text: string): string[] {
  return [...new Set(Array.from(text.matchAll(PLACEHOLDER), (match) => match[1] ?? ''))].filter(
    (key) => key.length > 0,
  )
}

function missingInputsOf(ws: Workspace, vars: AgentBundleVars | undefined): string[] {
  const given = new Set(
    Object.entries(vars ?? {})
      .filter(([, value]) => value.trim().length > 0)
      .map(([key]) => key.toLowerCase()),
  )
  return ws.inputs
    .filter((input) => input.required && !given.has(input.name.toLowerCase()))
    .map((input) => input.name)
}

function varsSection(vars: AgentBundleVars | undefined): string {
  if (vars === undefined) return ''
  const entries = Object.entries(vars)
  if (entries.length === 0) return ''
  return [
    '---',
    '',
    '## Parâmetros desta execução',
    '',
    ...entries.map(([key, value]) => `${key}: ${value}`),
  ].join('\n')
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
  const { vars } = options
  const body = bundlePrompt(
    { ...agent, instructions: fillVars(agent.instructions, vars) },
    plan,
    skills.map((skill) => ({ ...skill, instructions: fillVars(skill.instructions, vars) })),
    bundled.map((skill) => ({
      ...skill,
      files: skill.files.map((file) =>
        file.content === undefined ? file : { ...file, content: fillVars(file.content, vars) },
      ),
    })),
    options.runId,
  )
  const prompt = joinBlocks(body, varsSection(vars))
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
    unresolvedVars: placeholdersOf(body),
    missingInputs: missingInputsOf(ws, vars),
    prompt,
    chars: prompt.length,
  }
}
