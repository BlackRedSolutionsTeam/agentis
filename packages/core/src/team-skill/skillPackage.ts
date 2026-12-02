import type { Workspace } from '../types'
import { planTeam, type TeamSkill } from './plan'
import { skillBody } from './render'
import { byteLength, yamlFrontmatter } from './text'

const EXECUTABLE_EXTENSIONS = /\.(?:sh|py|js|ts|rb|pl)$/i
const SKILL_FILE = 'SKILL.md'

export type SkillPackageTarget = { skillId: string } | { agentId: string }

export interface SkillPackageFile {
  path: string
  content: string
  mode: number
  bytes: number
}

export interface SkillPackage {
  name: string
  skills: string[]
  files: SkillPackageFile[]
}

export function isExecutablePath(path: string): boolean {
  return EXECUTABLE_EXTENSIONS.test(path) || path.toLowerCase().startsWith('scripts/')
}

function skillMarkdown(skill: TeamSkill): string {
  return yamlFrontmatter(
    [
      ['name', skill.slug],
      ['description', skill.description.length > 0 ? skill.description : skill.name],
    ],
    skillBody(skill),
  )
}

function entry(path: string, content: string, mode: number): SkillPackageFile {
  return { path, content, mode, bytes: byteLength(content) }
}

function filesOf(skill: TeamSkill): SkillPackageFile[] {
  return [
    entry(`${skill.slug}/${SKILL_FILE}`, skillMarkdown(skill), 0o644),
    ...skill.files.map((file) =>
      entry(
        `${skill.slug}/${file.path}`,
        file.content,
        isExecutablePath(file.path) ? 0o755 : 0o644,
      ),
    ),
  ]
}

export function skillPackage(ws: Workspace, target: SkillPackageTarget): SkillPackage | null {
  const plan = planTeam(ws)
  if ('skillId' in target) {
    const index = ws.skills.findIndex((skill) => skill.id === target.skillId)
    const skill = plan.skills[index]
    if (index < 0 || skill === undefined) return null
    return { name: skill.slug, skills: [skill.slug], files: filesOf(skill) }
  }
  const agent = plan.agents.find((item) => item.id === target.agentId)
  if (agent === undefined) return null
  const skills = agent.skills.flatMap(
    (slug) => plan.skills.find((skill) => skill.slug === slug) ?? [],
  )
  return {
    name: agent.slug,
    skills: skills.map((skill) => skill.slug),
    files: skills.flatMap(filesOf),
  }
}
