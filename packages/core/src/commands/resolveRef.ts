import type { Id } from '../types'

export type RefKind = 'agent' | 'skill'

export interface NamedItem {
  id: Id
  slug: string
  name: string
}

export interface CreatedRef {
  kind: RefKind
  id: Id
}

export type RefFailureCode = 'ref-not-found' | 'ref-ambiguous' | 'ref-wrong-kind'

export type RefResolution =
  | { ok: true; item: NamedItem }
  | { ok: false; code: RefFailureCode; message: string; candidates: string[] }

const MAX_CANDIDATES = 20

function describe(item: NamedItem): string {
  return `${item.slug} ("${item.name}")`
}

export function listCandidates(items: readonly NamedItem[]): string[] {
  return items.slice(0, MAX_CANDIDATES).map(describe)
}

function notFound(kind: RefKind, ref: string, items: readonly NamedItem[]): RefResolution {
  const hint =
    items.length === 0
      ? `This workflow has no ${kind}s yet.`
      : `Use one of the ${kind}s listed (slug, id or exact name).`
  return {
    ok: false,
    code: 'ref-not-found',
    message: `No ${kind} matches "${ref}". ${hint}`,
    candidates: listCandidates(items),
  }
}

function resolveBatchRef(
  kind: RefKind,
  ref: string,
  items: readonly NamedItem[],
  created: ReadonlyMap<string, CreatedRef>,
): RefResolution {
  const label = ref.slice(1)
  const target = created.get(label)
  if (target === undefined) {
    return {
      ok: false,
      code: 'ref-not-found',
      message: `Unknown batch reference "${ref}". Create it earlier in the same batch with "ref": "${label}".`,
      candidates: [...created.keys()].map((key) => `$${key}`),
    }
  }
  if (target.kind !== kind) {
    return {
      ok: false,
      code: 'ref-wrong-kind',
      message: `"${ref}" is a ${target.kind}, but a ${kind} is expected here.`,
      candidates: [],
    }
  }
  const item = items.find((candidate) => candidate.id === target.id)
  if (item === undefined) {
    return {
      ok: false,
      code: 'ref-not-found',
      message: `"${ref}" was deleted earlier in the same batch.`,
      candidates: [],
    }
  }
  return { ok: true, item }
}

function byName(items: readonly NamedItem[], ref: string): NamedItem[] {
  const exact = items.filter((item) => item.name === ref)
  if (exact.length > 0) return exact
  const lower = ref.trim().toLowerCase()
  return items.filter((item) => item.name.trim().toLowerCase() === lower)
}

export function resolveItem(
  kind: RefKind,
  ref: string,
  items: readonly NamedItem[],
  created: ReadonlyMap<string, CreatedRef>,
): RefResolution {
  if (ref.startsWith('$')) return resolveBatchRef(kind, ref, items, created)
  const direct =
    items.find((item) => item.id === ref) ?? items.find((item) => item.slug === ref.trim())
  if (direct !== undefined) return { ok: true, item: direct }
  const named = byName(items, ref)
  const [first] = named
  if (named.length === 1 && first !== undefined) return { ok: true, item: first }
  if (named.length > 1) {
    return {
      ok: false,
      code: 'ref-ambiguous',
      message: `More than one ${kind} is named "${ref}". Use the slug of one of them.`,
      candidates: listCandidates(named),
    }
  }
  return notFound(kind, ref, items)
}
