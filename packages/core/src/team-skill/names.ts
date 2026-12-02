import { LIMITS } from '../limits'
import { slugify, uniqueSlug } from '../slug'

const FALLBACK = 'workflow'

export interface TeamSkillNameInput {
  id: string
  workflowName: string
  projectName: string | null
}

function joinSlugs(projectSlug: string, workflowSlug: string): string {
  return `${projectSlug}-${workflowSlug}`.slice(0, LIMITS.slug).replace(/-+$/g, '')
}

export function teamSkillName(input: Omit<TeamSkillNameInput, 'id'>): string {
  const workflowSlug = slugify(input.workflowName, FALLBACK)
  if (input.projectName === null) return workflowSlug
  return joinSlugs(slugify(input.projectName, 'projeto'), workflowSlug)
}

export function teamSkillNames(items: readonly TeamSkillNameInput[]): Map<string, string> {
  const names = new Map<string, string>()
  const taken = new Set<string>()
  for (const item of items) {
    const name = uniqueSlug(teamSkillName(item), taken)
    taken.add(name)
    names.set(item.id, name)
  }
  return names
}
