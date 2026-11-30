import {
  type Id,
  type Workspace,
  analyzeDelegations,
  descendantsOf,
  findAgent,
  findDelegation,
  findLink,
  findSkill,
} from '@agentis/core'

export type ConnectionRejection = 'self' | 'skill-to-skill' | 'duplicate' | 'missing'

export interface ConnectionInput {
  source: Id
  target: Id
}

export type ConnectionVerdict =
  | { ok: true; kind: 'link'; agentId: Id; skillId: Id }
  | { ok: true; kind: 'delegation'; fromAgentId: Id; toAgentId: Id }
  | { ok: false; reason: ConnectionRejection; kind?: 'link' | 'delegation' }

export function resolveConnection(
  ws: Workspace,
  { source, target }: ConnectionInput,
): ConnectionVerdict {
  const sourceAgent = findAgent(ws, source)
  const targetAgent = findAgent(ws, target)
  const sourceSkill = findSkill(ws, source)
  const targetSkill = findSkill(ws, target)
  if (source === target) {
    return sourceAgent === undefined && sourceSkill === undefined
      ? { ok: false, reason: 'missing' }
      : { ok: false, reason: sourceAgent === undefined ? 'skill-to-skill' : 'self' }
  }
  if (sourceAgent !== undefined && targetAgent !== undefined) {
    if (findDelegation(ws, source, target) !== undefined) {
      return { ok: false, reason: 'duplicate', kind: 'delegation' }
    }
    return { ok: true, kind: 'delegation', fromAgentId: source, toAgentId: target }
  }
  const pair =
    sourceAgent !== undefined && targetSkill !== undefined
      ? { agentId: source, skillId: target }
      : sourceSkill !== undefined && targetAgent !== undefined
        ? { agentId: target, skillId: source }
        : null
  if (pair === null) {
    const known = (id: Id): boolean =>
      findAgent(ws, id) !== undefined || findSkill(ws, id) !== undefined
    return {
      ok: false,
      reason: known(source) && known(target) ? 'skill-to-skill' : 'missing',
    }
  }
  if (findLink(ws, pair.agentId, pair.skillId) !== undefined) {
    return { ok: false, reason: 'duplicate', kind: 'link' }
  }
  return { ok: true, kind: 'link', ...pair }
}

export function delegationClosesCycle(ws: Workspace, fromAgentId: Id, toAgentId: Id): boolean {
  return descendantsOf(analyzeDelegations(ws), toAgentId).includes(fromAgentId)
}
