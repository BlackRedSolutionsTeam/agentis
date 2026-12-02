import type { Id, Workspace } from '@agentis/core'
import type { RemoteEvent } from '@/shared/api/contract'
import type { SaveStatus } from '@/features/workspace'

export type RemoteDecision = 'ignore' | 'apply' | 'ask'

export interface DecisionInput {
  event: Pick<RemoteEvent, 'revision' | 'clientId'>
  ownClientId: string
  knownRevision: number
  saveStatus: SaveStatus
}

export function decideRemoteAction(input: DecisionInput): RemoteDecision {
  const { event, ownClientId, knownRevision, saveStatus } = input
  if (event.clientId === ownClientId) return 'ignore'
  if (event.revision <= knownRevision) return 'ignore'
  return saveStatus === 'idle' || saveStatus === 'saved' ? 'apply' : 'ask'
}

export interface WorkspaceDiff {
  addedNodeIds: Id[]
  removedNodeIds: Id[]
  changedNodeIds: Id[]
  addedLinkIds: Id[]
  removedLinkIds: Id[]
  total: number
}

interface Identified {
  id: Id
}

function idsOf(items: readonly Identified[]): Set<Id> {
  return new Set(items.map((item) => item.id))
}

function missingFrom(source: readonly Identified[], other: ReadonlySet<Id>): Id[] {
  return source.filter((item) => !other.has(item.id)).map((item) => item.id)
}

function changedIds<T extends Identified & { updatedAt: string }>(
  previous: readonly T[],
  next: readonly T[],
): Id[] {
  const before = new Map(previous.map((item) => [item.id, item.updatedAt]))
  return next
    .filter((item) => {
      const was = before.get(item.id)
      return was !== undefined && was !== item.updatedAt
    })
    .map((item) => item.id)
}

export function diffWorkspaces(previous: Workspace, next: Workspace): WorkspaceDiff {
  const previousNodes = [...previous.agents, ...previous.skills]
  const nextNodes = [...next.agents, ...next.skills]
  const previousLinks = [...previous.links, ...previous.delegations]
  const nextLinks = [...next.links, ...next.delegations]
  const addedNodeIds = missingFrom(nextNodes, idsOf(previousNodes))
  const removedNodeIds = missingFrom(previousNodes, idsOf(nextNodes))
  const changedNodeIds = [
    ...changedIds(previous.agents, next.agents),
    ...changedIds(previous.skills, next.skills),
  ]
  const addedLinkIds = missingFrom(nextLinks, idsOf(previousLinks))
  const removedLinkIds = missingFrom(previousLinks, idsOf(nextLinks))
  return {
    addedNodeIds,
    removedNodeIds,
    changedNodeIds,
    addedLinkIds,
    removedLinkIds,
    total:
      addedNodeIds.length +
      removedNodeIds.length +
      changedNodeIds.length +
      addedLinkIds.length +
      removedLinkIds.length,
  }
}

function plural(count: number, singular: string, many: string): string {
  return `${count} ${count === 1 ? singular : many}`
}

export function describeDiff(diff: WorkspaceDiff): string {
  const parts: string[] = []
  if (diff.addedNodeIds.length > 0) {
    parts.push(plural(diff.addedNodeIds.length, 'item novo', 'itens novos'))
  }
  if (diff.removedNodeIds.length > 0) {
    parts.push(plural(diff.removedNodeIds.length, 'item removido', 'itens removidos'))
  }
  if (diff.changedNodeIds.length > 0) {
    parts.push(plural(diff.changedNodeIds.length, 'item alterado', 'itens alterados'))
  }
  if (diff.addedLinkIds.length > 0) {
    parts.push(plural(diff.addedLinkIds.length, 'ligação nova', 'ligações novas'))
  }
  if (diff.removedLinkIds.length > 0) {
    parts.push(plural(diff.removedLinkIds.length, 'ligação removida', 'ligações removidas'))
  }
  return parts.length === 0 ? 'Sem diferenças no conteúdo' : parts.join(', ')
}

export function remoteActorLabel(source: RemoteEvent['source'], clientName?: string): string {
  if (source === 'mcp') return clientName === undefined ? 'a IA' : `a IA (${clientName})`
  if (source === 'import') return 'uma importação'
  if (source === 'community') return 'o autor do original'
  return 'outra aba'
}

export type AiPresence = 'hidden' | 'connected' | 'editing'

export const AI_EDITING_MS = 4000
export const AI_CONNECTED_MS = 5 * 60 * 1000

export function aiPresenceAt(lastAiEventAt: number | null, now: number): AiPresence {
  if (lastAiEventAt === null) return 'hidden'
  const elapsed = now - lastAiEventAt
  if (elapsed < AI_EDITING_MS) return 'editing'
  return elapsed < AI_CONNECTED_MS ? 'connected' : 'hidden'
}
