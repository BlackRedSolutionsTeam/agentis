import { LIMITS, SLUG_PATTERN } from './limits'

export function isValidSlug(value: string): boolean {
  return value.length <= LIMITS.slug && SLUG_PATTERN.test(value)
}

export function slugify(name: string, fallback: string): string {
  const slug = name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^[^a-z]+/, '')
    .slice(0, LIMITS.slug)
    .replace(/-+$/g, '')
  return isValidSlug(slug) ? slug : fallback
}

export function uniqueSlug(base: string, taken: Iterable<string>): string {
  const used = new Set(taken)
  if (!used.has(base)) return base
  for (let suffix = 2; ; suffix += 1) {
    const tail = `-${suffix}`
    const candidate = `${base.slice(0, LIMITS.slug - tail.length).replace(/-+$/g, '')}${tail}`
    if (!used.has(candidate)) return candidate
  }
}

export type SlugKind = 'agent' | 'skill'

const PLACEHOLDER_SLUG: Record<SlugKind, { pattern: RegExp; fallback: string }> = {
  agent: { pattern: /^novo-agente(-\d+)?$/, fallback: 'agente' },
  skill: { pattern: /^nova-skill(-\d+)?$/, fallback: 'skill' },
}

export function slugAfterRename(
  kind: SlugKind,
  currentSlug: string,
  name: string,
  taken: Iterable<string>,
): string | null {
  const rule = PLACEHOLDER_SLUG[kind]
  if (!rule.pattern.test(currentSlug)) return null
  const next = uniqueSlug(slugify(name, rule.fallback), taken)
  return next === currentSlug ? null : next
}
