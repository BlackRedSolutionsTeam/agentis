import { domainError, type DomainError } from '../errors'
import { LIMITS } from '../limits'
import { err, ok, type Result } from '../result'
import type { Delegation, Id, Workspace } from '../types'
import { systemContext, type Added, type OpContext } from './context'
import { findAgent, findDelegation } from './queries'

export function delegate(
  ws: Workspace,
  fromAgentId: Id,
  toAgentId: Id,
  ctx: OpContext = systemContext,
): Result<Added<Delegation>, DomainError> {
  if (findAgent(ws, fromAgentId) === undefined || findAgent(ws, toAgentId) === undefined) {
    return err(domainError('not-found', 'Agente não encontrado.'))
  }
  if (fromAgentId === toAgentId) {
    return err(domainError('delegation-self', 'Um agente não pode delegar para ele mesmo.'))
  }
  if (findDelegation(ws, fromAgentId, toAgentId) !== undefined) {
    return err(domainError('delegation-duplicated', 'Já delega.'))
  }
  if (ws.delegations.length >= LIMITS.delegations) {
    return err(
      domainError(
        'limit-delegations',
        `O workspace aceita no máximo ${LIMITS.delegations} delegações.`,
      ),
    )
  }
  const now = ctx.now()
  const delegation: Delegation = { id: ctx.newId(), fromAgentId, toAgentId, createdAt: now }
  return ok({
    workspace: { ...ws, delegations: [...ws.delegations, delegation], updatedAt: now },
    item: delegation,
  })
}

export function undelegate(
  ws: Workspace,
  delegationId: Id,
  ctx: OpContext = systemContext,
): Result<Workspace, DomainError> {
  if (!ws.delegations.some((delegation) => delegation.id === delegationId)) {
    return err(domainError('not-found', 'Delegação não encontrada.'))
  }
  return ok({
    ...ws,
    delegations: ws.delegations.filter((delegation) => delegation.id !== delegationId),
    updatedAt: ctx.now(),
  })
}

export function undelegatePair(
  ws: Workspace,
  fromAgentId: Id,
  toAgentId: Id,
  ctx: OpContext = systemContext,
): Result<Workspace, DomainError> {
  const delegation = findDelegation(ws, fromAgentId, toAgentId)
  if (delegation === undefined) return err(domainError('not-found', 'Delegação não encontrada.'))
  return undelegate(ws, delegation.id, ctx)
}
