import type { ProjectList, ProjectSummary, WorkflowSummary } from '@/shared/api/contract'

export const PROJECT_PARAM = 'projeto'
export const NO_PROJECT_PARAM = 'sem'
export const NO_PROJECT_KEY = 'none'
export const NO_PROJECT_LABEL = 'Sem projeto'
export const ALL_LABEL = 'Todos os workflows'

export type ProjectFilter = { kind: 'all' } | { kind: 'none' } | { kind: 'project'; id: string }

export const ALL_FILTER: ProjectFilter = { kind: 'all' }
export const NONE_FILTER: ProjectFilter = { kind: 'none' }

const ID_PATTERN = /^[0-9a-f-]{1,64}$/i

export function parseProjectFilter(search: URLSearchParams): ProjectFilter {
  const raw = search.get(PROJECT_PARAM)
  if (raw === null || raw === '') return ALL_FILTER
  if (raw === NO_PROJECT_PARAM) return NONE_FILTER
  return ID_PATTERN.test(raw) ? { kind: 'project', id: raw.toLowerCase() } : ALL_FILTER
}

export function writeProjectFilter(
  current: URLSearchParams,
  filter: ProjectFilter,
): URLSearchParams {
  const params = new URLSearchParams(current)
  if (filter.kind === 'all') params.delete(PROJECT_PARAM)
  else params.set(PROJECT_PARAM, filter.kind === 'none' ? NO_PROJECT_PARAM : filter.id)
  return params
}

export function projectFilterPath(projectId: string | null): string {
  return `/app?${PROJECT_PARAM}=${projectId === null ? NO_PROJECT_PARAM : encodeURIComponent(projectId)}`
}

export function filterKey(filter: ProjectFilter): string {
  return filter.kind === 'project' ? filter.id : filter.kind
}

export function sameFilter(a: ProjectFilter, b: ProjectFilter): boolean {
  return filterKey(a) === filterKey(b)
}

export function filterProjectId(filter: ProjectFilter): string | null {
  return filter.kind === 'project' ? filter.id : null
}

export function isStaleFilter(
  filter: ProjectFilter,
  projects: readonly ProjectSummary[] | undefined,
): boolean {
  if (filter.kind !== 'project' || projects === undefined) return false
  return !projects.some((project) => project.id === filter.id)
}

export function effectiveProjectId(
  workflow: Pick<WorkflowSummary, 'projectId'>,
  projectIds: ReadonlySet<string> | null,
): string | null {
  if (workflow.projectId === null) return null
  if (projectIds === null) return workflow.projectId
  return projectIds.has(workflow.projectId) ? workflow.projectId : null
}

export function workflowsInFilter(
  items: readonly WorkflowSummary[],
  filter: ProjectFilter,
  projectIds: ReadonlySet<string> | null,
): WorkflowSummary[] {
  if (filter.kind === 'all') return [...items]
  const target = filter.kind === 'none' ? null : filter.id
  return items.filter((item) => effectiveProjectId(item, projectIds) === target)
}

export interface ProjectGroup {
  key: string
  project: ProjectSummary | null
  items: WorkflowSummary[]
}

export function groupByProject(
  projects: readonly ProjectSummary[],
  items: readonly WorkflowSummary[],
): ProjectGroup[] {
  const ids = new Set(projects.map((project) => project.id))
  const buckets = new Map<string, WorkflowSummary[]>()
  for (const item of items) {
    const key = effectiveProjectId(item, ids) ?? NO_PROJECT_KEY
    const bucket = buckets.get(key)
    if (bucket === undefined) buckets.set(key, [item])
    else bucket.push(item)
  }
  return [
    ...projects.map((project) => ({
      key: project.id,
      project,
      items: buckets.get(project.id) ?? [],
    })),
    { key: NO_PROJECT_KEY, project: null, items: buckets.get(NO_PROJECT_KEY) ?? [] },
  ]
}

export function sortProjects(projects: readonly ProjectSummary[]): ProjectSummary[] {
  return [...projects].sort((a, b) => a.position - b.position || a.id.localeCompare(b.id))
}

export interface ReorderPlan {
  projects: ProjectSummary[]
  after: string | null
}

export function reorderProjects(
  projects: readonly ProjectSummary[],
  movingId: string,
  beforeId: string | null,
): ReorderPlan | null {
  const sorted = sortProjects(projects)
  const moving = sorted.find((project) => project.id === movingId)
  if (moving === undefined || beforeId === movingId) return null
  const rest = sorted.filter((project) => project.id !== movingId)
  const index = beforeId === null ? rest.length : rest.findIndex((p) => p.id === beforeId)
  if (index === -1) return null
  const after = index === 0 ? null : (rest[index - 1]?.id ?? null)
  const currentIndex = sorted.findIndex((project) => project.id === movingId)
  const currentAfter = currentIndex === 0 ? null : (sorted[currentIndex - 1]?.id ?? null)
  if (after === currentAfter) return null
  const order = [...rest.slice(0, index), moving, ...rest.slice(index)]
  const positioned = order.map((project, position) => ({ ...project, position: position + 1 }))
  return { projects: positioned, after }
}

export function moveWorkflows(
  items: readonly WorkflowSummary[],
  ids: readonly string[],
  projectId: string | null,
): WorkflowSummary[] {
  const moving = new Set(ids)
  return items.map((item) => (moving.has(item.id) ? { ...item, projectId } : item))
}

export function recountProjects(list: ProjectList, items: readonly WorkflowSummary[]): ProjectList {
  const ids = new Set(list.items.map((project) => project.id))
  const counts = new Map<string, number>()
  let unassigned = 0
  for (const item of items) {
    const key = effectiveProjectId(item, ids)
    if (key === null) unassigned += 1
    else counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  return {
    items: list.items.map((project) => ({
      ...project,
      workflowCount: counts.get(project.id) ?? 0,
    })),
    unassignedCount: unassigned,
  }
}

export function countLabel(count: number): string {
  return `${count} ${count === 1 ? 'workflow' : 'workflows'}`
}

export function deletionSummary(name: string, count: number): string {
  if (count === 0) return `«${name}» está vazio. Nenhum workflow será alterado.`
  const verb = count === 1 ? 'vai' : 'vão'
  return `${countLabel(count)} ${verb} para "${NO_PROJECT_LABEL}". Nenhum workflow é excluído.`
}

function normalize(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim()
}

export function matchProjects(
  projects: readonly ProjectSummary[],
  query: string,
): ProjectSummary[] {
  const needle = normalize(query)
  if (needle === '') return [...projects]
  return projects.filter((project) => normalize(project.name).includes(needle))
}

export function nameTaken(projects: readonly ProjectSummary[], name: string, exceptId?: string) {
  const key = normalize(name)
  return projects.some((project) => project.id !== exceptId && normalize(project.name) === key)
}
