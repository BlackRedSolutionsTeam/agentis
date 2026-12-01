import {
  type Id,
  type Position,
  type Workspace,
  duplicateNodes,
  edgesTouching,
  findAgent,
  findDelegation,
  findLink,
  findSkill,
  removeNodesAndLinks,
} from '@agentis/core'
import { findFreePosition, NODE_SIZE } from '@agentis/core/layout'
import { useWorkspaceStore } from '@/features/workspace'
import { useEffectsStore } from '@/shared/motion'
import { confirm } from '@/shared/ui/confirmStore'
import { announce, toast } from '@/shared/ui/toastStore'
import { useUiSignals } from '@/shared/ui/uiSignals'
import { LEAVE_MS, useCanvasUi } from './canvasUiStore'
import { delegationClosesCycle, resolveConnection } from './connectionRules'

const REDUCED_LEAVE_MS = 80

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
}

let deleting = false

export function undoWhenUnchanged(revision: number): void {
  if (!useWorkspaceStore.getState().undoIfRevision(revision)) {
    toast('Já houve outras alterações; use ⌘Z.')
  }
}

export function addNodeAt(kind: 'agent' | 'skill', center: Position): Id | null {
  const store = useWorkspaceStore.getState()
  const ws = store.workspace
  if (ws === null) return null
  const size = NODE_SIZE[kind]
  const occupied = [
    ...ws.agents.map((agent) => ({ position: agent.position, size: NODE_SIZE.agent })),
    ...ws.skills.map((skill) => ({ position: skill.position, size: NODE_SIZE.skill })),
  ]
  const position = findFreePosition(center, size, occupied)
  const created = kind === 'agent' ? store.addAgent({ position }) : store.addSkill({ position })
  if (!created.ok) {
    toast(created.error.message, { kind: 'error' })
    return null
  }
  const id = created.value.id
  useCanvasUi.getState().markFresh([id], [])
  store.select({ nodeIds: [id], linkIds: [] })
  useUiSignals.getState().requestNameFocus(id)
  announce(kind === 'agent' ? 'Agente criado' : 'Skill criada')
  return id
}

export function connectNodes(source: Id, target: Id): boolean {
  const store = useWorkspaceStore.getState()
  const ws = store.workspace
  if (ws === null) return false
  const verdict = resolveConnection(ws, { source, target })
  if (!verdict.ok) {
    if (verdict.reason === 'duplicate')
      toast(verdict.kind === 'delegation' ? 'Já delega' : 'Já ligados')
    return false
  }
  if (verdict.kind === 'delegation')
    return createDelegation(ws, verdict.fromAgentId, verdict.toAgentId)
  const created = store.connect(verdict.agentId, verdict.skillId)
  if (!created.ok) {
    toast(created.error.message, { kind: 'error' })
    return false
  }
  useCanvasUi.getState().markFresh([], [created.value.id])
  const agent = findAgent(ws, verdict.agentId)
  const skill = findSkill(ws, verdict.skillId)
  announce(`Skill ${skill?.name ?? ''} ligada ao agente ${agent?.name ?? ''}`)
  return true
}

function createDelegation(ws: Workspace, fromAgentId: Id, toAgentId: Id): boolean {
  const closesCycle = delegationClosesCycle(ws, fromAgentId, toAgentId)
  const created = useWorkspaceStore.getState().delegate(fromAgentId, toAgentId)
  if (!created.ok) {
    toast(created.error.code === 'delegation-duplicated' ? 'Já delega' : created.error.message, {
      kind: created.error.code === 'delegation-duplicated' ? 'info' : 'error',
    })
    return false
  }
  useCanvasUi.getState().markFresh([], [created.value.id])
  const from = findAgent(ws, fromAgentId)
  const to = findAgent(ws, toAgentId)
  announce(`O agente ${from?.name ?? ''} delega para ${to?.name ?? ''}`)
  if (closesCycle) toast('Ciclo de delegação criado. Veja em Problemas.')
  return true
}

export function toggleDelegation(fromAgentId: Id, toAgentId: Id): void {
  const ws = useWorkspaceStore.getState().workspace
  if (ws === null) return
  const delegation = findDelegation(ws, fromAgentId, toAgentId)
  if (delegation === undefined) connectNodes(fromAgentId, toAgentId)
  else void deleteItems([], [delegation.id])
}

export type ConnectedKind = 'subagent' | 'orchestrator' | 'skill' | 'agent'

const CONNECTED_MESSAGE: Record<ConnectedKind, string> = {
  subagent: 'Sub-agente criado e ligado',
  orchestrator: 'Orquestrador criado e ligado',
  skill: 'Skill criada e ligada',
  agent: 'Agente criado e ligado',
}

function positionBeside(ws: Workspace, kind: ConnectedKind, drop: Position): Position {
  const nodeKind = kind === 'skill' ? 'skill' : 'agent'
  const size = NODE_SIZE[nodeKind]
  const toTheLeft = kind === 'orchestrator' || kind === 'agent'
  const center = { x: drop.x + (toTheLeft ? -size.width / 2 : size.width / 2), y: drop.y }
  const occupied = [
    ...ws.agents.map((agent) => ({ position: agent.position, size: NODE_SIZE.agent })),
    ...ws.skills.map((skill) => ({ position: skill.position, size: NODE_SIZE.skill })),
  ]
  return findFreePosition(center, size, occupied)
}

export function createConnected(kind: ConnectedKind, originId: Id, drop?: Position): Id | null {
  const store = useWorkspaceStore.getState()
  const ws = store.workspace
  if (ws === null) return null
  const position = drop === undefined ? undefined : positionBeside(ws, kind, drop)
  const input = position === undefined ? {} : { position }
  const created =
    kind === 'subagent'
      ? store.addSubAgent(originId, input)
      : kind === 'orchestrator'
        ? store.addDelegator(originId, input)
        : kind === 'skill'
          ? store.addLinkedSkill(originId, input)
          : store.addLinkedAgent(originId, input)
  if (!created.ok) {
    toast(created.error.message, { kind: 'error' })
    return null
  }
  const { nodeId, edgeId } = created.value
  useCanvasUi.getState().markFresh([nodeId], [edgeId])
  store.select({ nodeIds: [nodeId], linkIds: [] })
  useUiSignals.getState().requestNameFocus(nodeId)
  announce(CONNECTED_MESSAGE[kind])
  return nodeId
}

export async function deleteItems(
  nodeIds: readonly Id[],
  linkIds: readonly Id[],
  onConfirmed?: () => void,
): Promise<void> {
  if (deleting) return
  deleting = true
  try {
    await runDeletion(nodeIds, linkIds, onConfirmed)
  } finally {
    deleting = false
  }
}

async function runDeletion(
  nodeIds: readonly Id[],
  linkIds: readonly Id[],
  onConfirmed?: () => void,
): Promise<void> {
  const store = useWorkspaceStore.getState()
  const ws = store.workspace
  if (ws === null || (nodeIds.length === 0 && linkIds.length === 0)) return

  const impacts = nodeIds.flatMap((id) => {
    const kind = findAgent(ws, id) === undefined ? 'skill' : 'agent'
    const impact = store.describeRemoval(kind, id)
    return impact === null ? [] : [impact]
  })
  const linked = impacts.filter((impact) => impact.message !== null)
  if (linked.length > 0) {
    const [only] = impacts
    const single = impacts.length === 1 && only !== undefined
    const answer = await confirm({
      title: single ? `Excluir «${only.name}»?` : `Excluir ${impacts.length} itens?`,
      message: single
        ? (only.message ?? '')
        : linked.map((impact) => `${impact.name}: ${impact.message ?? ''}`).join('\n'),
      details: 'As ligações e delegações também serão removidas. Dá para desfazer logo depois.',
      confirmLabel: 'Excluir',
    })
    if (answer !== 'confirm') return
  }

  onConfirmed?.()
  const ui = useCanvasUi.getState()
  ui.markLeaving(nodeIds, edgesTouching(ws, nodeIds, linkIds))
  const reduced = useEffectsStore.getState().preference === 'reduced'
  await sleep(reduced ? REDUCED_LEAVE_MS : LEAVE_MS)

  const latest = useWorkspaceStore.getState().workspace
  if (latest === null || latest.id !== ws.id) {
    ui.clearLeaving()
    return
  }
  const existingNodes = nodeIds.filter(
    (id) => findAgent(latest, id) !== undefined || findSkill(latest, id) !== undefined,
  )
  const existingLinks = linkIds.filter(
    (id) =>
      latest.links.some((link) => link.id === id) ||
      latest.delegations.some((delegation) => delegation.id === id),
  )
  if (existingNodes.length === 0 && existingLinks.length === 0) {
    ui.clearLeaving()
    return
  }
  useWorkspaceStore.getState().commitWorkspace(removeNodesAndLinks(latest, nodeIds, linkIds))
  ui.clearLeaving()
  const { revision } = useWorkspaceStore.getState()

  const [firstId] = nodeIds
  const name =
    nodeIds.length === 1 && firstId !== undefined
      ? (findAgent(ws, firstId)?.name ?? findSkill(ws, firstId)?.name ?? '')
      : ''
  const message =
    nodeIds.length === 0
      ? removedEdgesMessage(ws, linkIds)
      : nodeIds.length === 1
        ? `«${name}» excluído`
        : `${nodeIds.length} itens excluídos`
  toast(message, {
    action: {
      label: 'Desfazer',
      run: () => {
        undoWhenUnchanged(revision)
      },
    },
  })
  announce(`${message}. Desfazer disponível`)
}

function removedEdgesMessage(ws: Workspace, edgeIds: readonly Id[]): string {
  const delegations = edgeIds.filter((id) => ws.delegations.some((item) => item.id === id)).length
  const links = edgeIds.length - delegations
  if (links === 0)
    return delegations === 1 ? 'Delegação removida' : `${delegations} delegações removidas`
  if (delegations === 0) return links === 1 ? 'Ligação removida' : `${links} ligações removidas`
  return `${edgeIds.length} conexões removidas`
}

export function deleteSelection(onConfirmed?: () => void): Promise<void> {
  const { selection } = useWorkspaceStore.getState()
  return deleteItems(selection.nodeIds, selection.linkIds, onConfirmed)
}

export function duplicateSelection(): void {
  const store = useWorkspaceStore.getState()
  const ws = store.workspace
  if (ws === null || store.selection.nodeIds.length === 0) return
  const result = duplicateNodes(ws, store.selection.nodeIds)
  if (!result.ok) {
    toast(result.error.message, { kind: 'error' })
    return
  }
  store.commitWorkspace(result.value.workspace)
  useCanvasUi
    .getState()
    .markFresh(result.value.nodeIds, [...result.value.linkIds, ...result.value.delegationIds])
  store.select({ nodeIds: result.value.nodeIds, linkIds: [] })
  announce('Cópia criada')
}

export function giveSkillAccess(agentId: Id, skillId: Id): boolean {
  const ws = useWorkspaceStore.getState().workspace
  if (ws === null) return false
  const agent = findAgent(ws, agentId)
  const skill = findSkill(ws, skillId)
  if (agent === undefined || skill === undefined) return false
  if (findLink(ws, agentId, skillId) !== undefined) {
    toast(`${agent.name} já tem acesso a ${skill.name}`)
    return false
  }
  const linked = connectNodes(agentId, skillId)
  if (linked) useCanvasUi.getState().pingNode(agentId)
  return linked
}

export function toggleLink(agentId: Id, skillId: Id): void {
  const ws = useWorkspaceStore.getState().workspace
  if (ws === null) return
  const link = findLink(ws, agentId, skillId)
  if (link === undefined) connectNodes(agentId, skillId)
  else void deleteItems([], [link.id])
}
