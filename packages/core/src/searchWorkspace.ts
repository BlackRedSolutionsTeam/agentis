import type { Id, Workspace } from './types'

export type SearchField = 'name' | 'slug' | 'description' | 'instructions' | 'file'

export interface SearchMatch {
  kind: 'agent' | 'skill'
  id: Id
  slug: string
  name: string
  field: SearchField
  path?: string
  line: number
  text: string
}

export interface SearchResult {
  matches: SearchMatch[]
  total: number
  truncated: boolean
}

export interface SearchScope {
  kind?: 'agent' | 'skill'
  slug?: string
  field?: 'instructions' | 'description' | 'file'
}

export interface SearchOptions {
  caseSensitive?: boolean
  limit?: number
  scope?: SearchScope
}

export const SEARCH_LIMITS = {
  query: 200,
  defaultMatches: 100,
  maxMatches: 500,
  lineChars: 240,
} as const

interface Owner {
  kind: SearchMatch['kind']
  id: Id
  slug: string
  name: string
}

interface Target {
  field: SearchField
  path?: string
  content: string
}

function clip(line: string, at: number, length: number): string {
  const max = SEARCH_LIMITS.lineChars
  if (line.length <= max) return line
  const start = Math.max(0, Math.min(at - Math.floor((max - length) / 2), line.length - max))
  const end = start + max
  return `${start > 0 ? '…' : ''}${line.slice(start, end)}${end < line.length ? '…' : ''}`
}

function* targetsOf(ws: Workspace): Generator<[Owner, Target]> {
  for (const agent of ws.agents) {
    const owner: Owner = { kind: 'agent', id: agent.id, slug: agent.slug, name: agent.name }
    yield [owner, { field: 'name', content: agent.name }]
    yield [owner, { field: 'slug', content: agent.slug }]
    yield [owner, { field: 'description', content: agent.description }]
    yield [owner, { field: 'instructions', content: agent.instructions }]
  }
  for (const skill of ws.skills) {
    const owner: Owner = { kind: 'skill', id: skill.id, slug: skill.slug, name: skill.name }
    yield [owner, { field: 'name', content: skill.name }]
    yield [owner, { field: 'slug', content: skill.slug }]
    yield [owner, { field: 'description', content: skill.description }]
    yield [owner, { field: 'instructions', content: skill.instructions }]
    for (const file of skill.files) {
      yield [owner, { field: 'file', path: file.path, content: file.content }]
    }
  }
}

function inScope(owner: Owner, target: Target, scope: SearchScope | undefined): boolean {
  if (scope === undefined) return true
  if (scope.kind !== undefined && owner.kind !== scope.kind) return false
  if (scope.slug !== undefined && owner.slug !== scope.slug.trim().toLowerCase()) return false
  if (scope.field !== undefined && target.field !== scope.field) return false
  return true
}

export function searchWorkspace(
  ws: Workspace,
  query: string,
  options: SearchOptions = {},
): SearchResult {
  const limit = Math.min(
    Math.max(1, options.limit ?? SEARCH_LIMITS.defaultMatches),
    SEARCH_LIMITS.maxMatches,
  )
  const caseSensitive = options.caseSensitive ?? false
  const needle = caseSensitive ? query : query.toLowerCase()
  const matches: SearchMatch[] = []
  let total = 0
  if (needle === '') return { matches, total, truncated: false }
  for (const [owner, target] of targetsOf(ws)) {
    if (!inScope(owner, target, options.scope)) continue
    const lines = target.content.split(/\r?\n/)
    for (const [index, line] of lines.entries()) {
      const haystack = caseSensitive ? line : line.toLowerCase()
      const at = haystack.indexOf(needle)
      if (at === -1) continue
      total += 1
      if (matches.length >= limit) continue
      matches.push({
        ...owner,
        field: target.field,
        ...(target.path === undefined ? {} : { path: target.path }),
        line: index + 1,
        text: clip(line, at, needle.length),
      })
    }
  }
  return { matches, total, truncated: total > matches.length }
}
