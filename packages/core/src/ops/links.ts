import { domainError, type DomainError } from '../errors'
import { LIMITS } from '../limits'
import { err, ok, type Result } from '../result'
import type { Id, Link, Workspace } from '../types'
import { systemContext, type Added, type OpContext } from './context'
import { findAgent, findLink, findSkill } from './queries'

export function connect(
  ws: Workspace,
  agentId: Id,
  skillId: Id,
  ctx: OpContext = systemContext,
): Result<Added<Link>, DomainError> {
  if (findAgent(ws, agentId) === undefined) {
    return err(domainError('not-found', 'Agente não encontrado.'))
  }
  if (findSkill(ws, skillId) === undefined) {
    return err(domainError('not-found', 'Skill não encontrada.'))
  }
  if (findLink(ws, agentId, skillId) !== undefined) {
    return err(domainError('link-duplicated', 'Já ligados.'))
  }
  if (ws.links.length >= LIMITS.links) {
    return err(domainError('limit-links', `O workspace aceita no máximo ${LIMITS.links} ligações.`))
  }
  const now = ctx.now()
  const link: Link = { id: ctx.newId(), agentId, skillId, createdAt: now }
  return ok({ workspace: { ...ws, links: [...ws.links, link], updatedAt: now }, item: link })
}

export function disconnect(
  ws: Workspace,
  linkId: Id,
  ctx: OpContext = systemContext,
): Result<Workspace, DomainError> {
  if (!ws.links.some((link) => link.id === linkId)) {
    return err(domainError('not-found', 'Ligação não encontrada.'))
  }
  return ok({ ...ws, links: ws.links.filter((link) => link.id !== linkId), updatedAt: ctx.now() })
}

export function disconnectPair(
  ws: Workspace,
  agentId: Id,
  skillId: Id,
  ctx: OpContext = systemContext,
): Result<Workspace, DomainError> {
  const link = findLink(ws, agentId, skillId)
  if (link === undefined) return err(domainError('not-found', 'Ligação não encontrada.'))
  return disconnect(ws, link.id, ctx)
}
