import { domainError, type DomainError } from './errors'
import { LIMITS } from './limits'
import { err, ok, type Result } from './result'
import { findFreePosition, NODE_SIZE } from './layout/placement'
import type { Id, Position, Workspace } from './types'
import {
  addAgent,
  addSkill,
  addSkillFile,
  connect,
  delegate,
  findAgent,
  findSkill,
  systemContext,
  type NewAgentInput,
  type NewSkillInput,
  type OpContext,
} from './workspaceOps'

export const DUPLICATE_OFFSET = 32
const COPY_SUFFIX = ' (cópia)'

export interface DuplicateResult {
  workspace: Workspace
  nodeIds: Id[]
  linkIds: Id[]
  delegationIds: Id[]
}

export interface CreatedConnected {
  workspace: Workspace
  nodeId: Id
  edgeId: Id
}

const SIDE_GAP = 120

export function removeNodesAndLinks(
  ws: Workspace,
  nodeIds: readonly Id[],
  edgeIds: readonly Id[],
  ctx: OpContext = systemContext,
): Workspace {
  const nodes = new Set(nodeIds)
  const edges = new Set(edgeIds)
  return {
    ...ws,
    agents: ws.agents.filter((agent) => !nodes.has(agent.id)),
    skills: ws.skills.filter((skill) => !nodes.has(skill.id)),
    links: ws.links.filter(
      (link) => !edges.has(link.id) && !nodes.has(link.agentId) && !nodes.has(link.skillId),
    ),
    delegations: ws.delegations.filter(
      (delegation) =>
        !edges.has(delegation.id) &&
        !nodes.has(delegation.fromAgentId) &&
        !nodes.has(delegation.toAgentId),
    ),
    updatedAt: ctx.now(),
  }
}

export function edgesTouching(ws: Workspace, nodeIds: readonly Id[], edgeIds: readonly Id[]): Id[] {
  const nodes = new Set(nodeIds)
  const edges = new Set(edgeIds)
  const links = ws.links
    .filter((link) => edges.has(link.id) || nodes.has(link.agentId) || nodes.has(link.skillId))
    .map((link) => link.id)
  const delegations = ws.delegations
    .filter(
      (delegation) =>
        edges.has(delegation.id) ||
        nodes.has(delegation.fromAgentId) ||
        nodes.has(delegation.toAgentId),
    )
    .map((delegation) => delegation.id)
  return [...links, ...delegations]
}

export const linksTouching = edgesTouching

function copyName(name: string): string {
  return `${name.slice(0, LIMITS.name - COPY_SUFFIX.length).trimEnd()}${COPY_SUFFIX}`
}

export function duplicateNodes(
  ws: Workspace,
  ids: readonly Id[],
  ctx: OpContext = systemContext,
): Result<DuplicateResult, DomainError> {
  let current = ws
  const nodeIds: Id[] = []
  const linkIds: Id[] = []
  const delegationIds: Id[] = []
  const copyOf = new Map<Id, Id>()
  for (const id of ids) {
    const agent = findAgent(ws, id)
    const skill = findSkill(ws, id)
    if (agent !== undefined) {
      const added = addAgent(
        current,
        {
          name: copyName(agent.name),
          description: agent.description,
          instructions: agent.instructions,
          model: agent.model,
          tools: [...agent.tools],
          color: agent.color,
          icon: agent.icon,
          position: {
            x: agent.position.x + DUPLICATE_OFFSET,
            y: agent.position.y + DUPLICATE_OFFSET,
          },
        },
        ctx,
      )
      if (!added.ok) return err(added.error)
      current = added.value.workspace
      nodeIds.push(added.value.item.id)
      copyOf.set(agent.id, added.value.item.id)
      for (const link of ws.links.filter((item) => item.agentId === agent.id)) {
        const linked = connect(current, added.value.item.id, link.skillId, ctx)
        if (!linked.ok) return err(linked.error)
        current = linked.value.workspace
        linkIds.push(linked.value.item.id)
      }
    } else if (skill !== undefined) {
      const added = addSkill(
        current,
        {
          name: copyName(skill.name),
          description: skill.description,
          instructions: skill.instructions,
          position: {
            x: skill.position.x + DUPLICATE_OFFSET,
            y: skill.position.y + DUPLICATE_OFFSET,
          },
        },
        ctx,
      )
      if (!added.ok) return err(added.error)
      current = added.value.workspace
      nodeIds.push(added.value.item.id)
      for (const file of skill.files) {
        const copied = addSkillFile(
          current,
          added.value.item.id,
          { path: file.path, content: file.content },
          ctx,
        )
        if (!copied.ok) return err(copied.error)
        current = copied.value.workspace
      }
    }
  }
  if (nodeIds.length === 0) {
    return err(domainError('not-found', 'Nada para duplicar.'))
  }
  for (const [originalId, copyId] of copyOf) {
    for (const delegation of ws.delegations.filter((item) => item.fromAgentId === originalId)) {
      const target = copyOf.get(delegation.toAgentId) ?? delegation.toAgentId
      const delegated = delegate(current, copyId, target, ctx)
      if (!delegated.ok) return err(delegated.error)
      current = delegated.value.workspace
      delegationIds.push(delegated.value.item.id)
    }
  }
  return ok({ workspace: current, nodeIds, linkIds, delegationIds })
}

function placeBeside(
  ws: Workspace,
  anchor: Position,
  kind: 'agent' | 'skill',
  side: 1 | -1,
): Position {
  const size = NODE_SIZE[kind]
  const center: Position = {
    x:
      anchor.x +
      (side === 1 ? NODE_SIZE.agent.width + SIDE_GAP + size.width / 2 : -SIDE_GAP - size.width / 2),
    y: anchor.y + NODE_SIZE.agent.height / 2,
  }
  const occupied = [
    ...ws.agents.map((agent) => ({ position: agent.position, size: NODE_SIZE.agent })),
    ...ws.skills.map((skill) => ({ position: skill.position, size: NODE_SIZE.skill })),
  ]
  return findFreePosition(center, size, occupied)
}

export function addSubAgent(
  ws: Workspace,
  fromAgentId: Id,
  input: NewAgentInput = {},
  ctx: OpContext = systemContext,
): Result<CreatedConnected, DomainError> {
  const parent = findAgent(ws, fromAgentId)
  if (parent === undefined) return err(domainError('not-found', 'Agente não encontrado.'))
  const position = input.position ?? placeBeside(ws, parent.position, 'agent', 1)
  const added = addAgent(ws, { ...input, position }, ctx)
  if (!added.ok) return err(added.error)
  const delegated = delegate(added.value.workspace, fromAgentId, added.value.item.id, ctx)
  if (!delegated.ok) return err(delegated.error)
  return ok({
    workspace: delegated.value.workspace,
    nodeId: added.value.item.id,
    edgeId: delegated.value.item.id,
  })
}

export function addDelegator(
  ws: Workspace,
  toAgentId: Id,
  input: NewAgentInput = {},
  ctx: OpContext = systemContext,
): Result<CreatedConnected, DomainError> {
  const target = findAgent(ws, toAgentId)
  if (target === undefined) return err(domainError('not-found', 'Agente não encontrado.'))
  const position = input.position ?? placeBeside(ws, target.position, 'agent', -1)
  const added = addAgent(ws, { ...input, position }, ctx)
  if (!added.ok) return err(added.error)
  const delegated = delegate(added.value.workspace, added.value.item.id, toAgentId, ctx)
  if (!delegated.ok) return err(delegated.error)
  return ok({
    workspace: delegated.value.workspace,
    nodeId: added.value.item.id,
    edgeId: delegated.value.item.id,
  })
}

export function addLinkedSkill(
  ws: Workspace,
  agentId: Id,
  input: NewSkillInput = {},
  ctx: OpContext = systemContext,
): Result<CreatedConnected, DomainError> {
  const agent = findAgent(ws, agentId)
  if (agent === undefined) return err(domainError('not-found', 'Agente não encontrado.'))
  const position = input.position ?? placeBeside(ws, agent.position, 'skill', 1)
  const added = addSkill(ws, { ...input, position }, ctx)
  if (!added.ok) return err(added.error)
  const linked = connect(added.value.workspace, agentId, added.value.item.id, ctx)
  if (!linked.ok) return err(linked.error)
  return ok({
    workspace: linked.value.workspace,
    nodeId: added.value.item.id,
    edgeId: linked.value.item.id,
  })
}

export function addLinkedAgent(
  ws: Workspace,
  skillId: Id,
  input: NewAgentInput = {},
  ctx: OpContext = systemContext,
): Result<CreatedConnected, DomainError> {
  const skill = findSkill(ws, skillId)
  if (skill === undefined) return err(domainError('not-found', 'Skill não encontrada.'))
  const position = input.position ?? placeBeside(ws, skill.position, 'agent', -1)
  const added = addAgent(ws, { ...input, position }, ctx)
  if (!added.ok) return err(added.error)
  const linked = connect(added.value.workspace, added.value.item.id, skillId, ctx)
  if (!linked.ok) return err(linked.error)
  return ok({
    workspace: linked.value.workspace,
    nodeId: added.value.item.id,
    edgeId: linked.value.item.id,
  })
}
