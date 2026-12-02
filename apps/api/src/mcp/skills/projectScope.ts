import { projectNameKey, slugify } from '@agentis/core'
import { notFound } from '../../http/problem'
import type { ProjectService } from '../../projects/service'
import type { McpProjectScope } from '../context'

export const PROJECT_HEADER = 'x-agentis-project'
const MAX_HEADER_LENGTH = 200

function matches(project: { id: string; name: string }, wanted: string): boolean {
  const lower = wanted.toLowerCase()
  return (
    project.id.toLowerCase() === lower ||
    projectNameKey(project.name) === projectNameKey(wanted) ||
    slugify(project.name, '') === lower
  )
}

export async function resolveProjectScope(
  projects: ProjectService,
  userId: string,
  header: string | undefined,
): Promise<McpProjectScope | null> {
  const wanted = header?.trim() ?? ''
  if (wanted === '') return null
  if (wanted.length > MAX_HEADER_LENGTH) throw notFound('Projeto não encontrado.')
  const { items } = await projects.list(userId)
  const project = items.find((item) => matches(item, wanted))
  if (project === undefined) throw notFound('Projeto não encontrado.')
  return { id: project.id, name: project.name }
}
