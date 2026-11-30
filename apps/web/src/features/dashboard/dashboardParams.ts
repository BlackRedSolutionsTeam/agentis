import type { WorkflowSummary } from '@/shared/api/contract'

export const SORT_OPTIONS = ['updated', 'name', 'created', 'agents'] as const
export type DashboardSort = (typeof SORT_OPTIONS)[number]
export type DashboardView = 'grid' | 'list'

export interface DashboardParams {
  q: string
  sort: DashboardSort
}

export const SORT_LABEL: Record<DashboardSort, string> = {
  updated: 'Atualizado recentemente',
  name: 'Nome A–Z',
  created: 'Criado recentemente',
  agents: 'Mais agentes',
}

export function parseParams(search: URLSearchParams): DashboardParams {
  const sort = SORT_OPTIONS.find((option) => option === search.get('ordem')) ?? 'updated'
  return { q: (search.get('q') ?? '').slice(0, 100), sort }
}

export function writeParams(
  current: URLSearchParams,
  next: Partial<DashboardParams>,
): URLSearchParams {
  const merged = { ...parseParams(current), ...next }
  const params = new URLSearchParams(current)
  if (merged.q.trim() === '') params.delete('q')
  else params.set('q', merged.q)
  if (merged.sort === 'updated') params.delete('ordem')
  else params.set('ordem', merged.sort)
  return params
}

function normalize(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
}

export function filterWorkflows(
  items: readonly WorkflowSummary[],
  query: string,
): WorkflowSummary[] {
  const needle = normalize(query.trim())
  if (needle === '') return [...items]
  return items.filter((item) => normalize(`${item.name} ${item.description}`).includes(needle))
}

export function sortWorkflows(
  items: readonly WorkflowSummary[],
  sort: DashboardSort,
): WorkflowSummary[] {
  const copy = [...items]
  const byName = (a: WorkflowSummary, b: WorkflowSummary): number =>
    a.name.localeCompare(b.name, 'pt-BR', { sensitivity: 'base' })
  switch (sort) {
    case 'name':
      return copy.sort(byName)
    case 'created':
      return copy.sort((a, b) => b.createdAt.localeCompare(a.createdAt) || byName(a, b))
    case 'agents':
      return copy.sort((a, b) => b.agentCount - a.agentCount || byName(a, b))
    default:
      return copy.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || byName(a, b))
  }
}

export function arrangeWorkflows(
  items: readonly WorkflowSummary[],
  params: DashboardParams,
): WorkflowSummary[] {
  return sortWorkflows(filterWorkflows(items, params.q), params.sort)
}

export interface Totals {
  workflows: number
  agents: number
  skills: number
}

export function totalsOf(items: readonly WorkflowSummary[]): Totals {
  return items.reduce<Totals>(
    (sum, item) => ({
      workflows: sum.workflows + 1,
      agents: sum.agents + item.agentCount,
      skills: sum.skills + item.skillCount,
    }),
    { workflows: 0, agents: 0, skills: 0 },
  )
}

export function greetingFor(hour: number, name: string): string {
  const first = name.trim().split(/\s+/)[0] ?? ''
  const salutation =
    hour < 5 ? 'Boa noite' : hour < 12 ? 'Bom dia' : hour < 18 ? 'Boa tarde' : 'Boa noite'
  return first === '' ? salutation : `${salutation}, ${first}`
}

export function uniqueCopyName(base: string, taken: readonly string[]): string {
  if (!taken.includes(base)) return base
  for (let n = 2; ; n += 1) {
    const candidate = `${base} ${n}`
    if (!taken.includes(candidate)) return candidate
  }
}
