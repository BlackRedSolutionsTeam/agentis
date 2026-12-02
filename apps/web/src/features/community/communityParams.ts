import type { CommunityRef, CommunitySort } from '@/shared/api/contract'

export const SORT_PARAM = 'ordem'
export const QUERY_PARAM = 'q'
export const RECENT_PARAM = 'recentes'
export const PAGE_SIZE = 48

export const SORT_OPTIONS: readonly { value: CommunitySort; label: string }[] = [
  { value: 'stars', label: 'Mais estrelas' },
  { value: 'recent', label: 'Recentes' },
]

export interface CommunityParams {
  q: string
  sort: CommunitySort
}

export function parseCommunityParams(search: URLSearchParams): CommunityParams {
  return {
    q: search.get(QUERY_PARAM) ?? '',
    sort: search.get(SORT_PARAM) === RECENT_PARAM ? 'recent' : 'stars',
  }
}

export function writeCommunityParams(
  current: URLSearchParams,
  patch: Partial<CommunityParams>,
): URLSearchParams {
  const next = new URLSearchParams(current)
  if (patch.q !== undefined) {
    if (patch.q.trim() === '') next.delete(QUERY_PARAM)
    else next.set(QUERY_PARAM, patch.q)
  }
  if (patch.sort !== undefined) {
    if (patch.sort === 'recent') next.set(SORT_PARAM, RECENT_PARAM)
    else next.delete(SORT_PARAM)
  }
  return next
}

export const COMMUNITY_PATH = '/app/comunidade'

export function listingPath(listingId: string): string {
  return `${COMMUNITY_PATH}/${encodeURIComponent(listingId)}`
}

export function listingUrl(origin: string, listingId: string): string {
  return `${origin}${listingPath(listingId)}`
}

export type CommunityBadgeKind = 'shared' | 'following' | 'frozen'

export function badgeOf(ref: CommunityRef | null | undefined): CommunityBadgeKind | null {
  if (ref === null || ref === undefined) return null
  if (ref.kind === 'source') return ref.shared ? 'shared' : null
  return ref.following ? 'following' : 'frozen'
}

export function isLinkedCopy(ref: CommunityRef | null | undefined): boolean {
  return ref?.kind === 'copy'
}

export type ShareBlock = 'linked' | 'empty' | null

export function shareBlockOf(ref: CommunityRef | null | undefined, agentCount: number): ShareBlock {
  if (isLinkedCopy(ref)) return 'linked'
  return agentCount === 0 ? 'empty' : null
}

export const SHARE_BLOCK_REASON: Record<Exclude<ShareBlock, null>, string> = {
  linked: 'Esta é uma cópia da comunidade. Desvincule para editar e compartilhar como seu.',
  empty: 'Adicione pelo menos um agente antes de compartilhar.',
}

export function countLabel(count: number, singular: string, plural: string): string {
  return `${count} ${count === 1 ? singular : plural}`
}

export function toggleStar<T extends { starredByMe: boolean; starCount: number }>(
  listing: T,
  starred: boolean,
): T {
  if (listing.starredByMe === starred) return listing
  return {
    ...listing,
    starredByMe: starred,
    starCount: Math.max(0, listing.starCount + (starred ? 1 : -1)),
  }
}

export function linkedCopyText(following: boolean): string {
  return following
    ? 'Cópia da comunidade: recebe as atualizações do autor'
    : 'Cópia da comunidade: o autor parou de compartilhar'
}
