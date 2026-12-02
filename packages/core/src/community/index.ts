import { analyzeDelegations } from '../delegation'
import { domainError, type DomainError } from '../errors'
import { err, ok, type Result } from '../result'
import type { AgentRole, Workspace } from '../types'

export interface ListingAgent {
  name: string
  description: string
  role: AgentRole
}

export interface ListingSkill {
  name: string
  description: string
}

export interface ListingPreview {
  agents: ListingAgent[]
  skills: ListingSkill[]
  delegationCount: number
}

export function listingPreview(ws: Workspace): ListingPreview {
  const { roles } = analyzeDelegations(ws)
  return {
    agents: ws.agents.map((agent) => ({
      name: agent.name,
      description: agent.description,
      role: roles.get(agent.id) ?? 'agent',
    })),
    skills: ws.skills.map((skill) => ({ name: skill.name, description: skill.description })),
    delegationCount: ws.delegations.length,
  }
}

export function canShare(ws: Workspace): Result<Workspace, DomainError> {
  if (ws.agents.length === 0) {
    return err(domainError('listing-empty', 'Adicione pelo menos um agente antes de compartilhar.'))
  }
  return ok(ws)
}
