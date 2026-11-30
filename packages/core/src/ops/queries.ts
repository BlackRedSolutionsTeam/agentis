import type { Agent, Delegation, Id, Link, Skill, Workspace } from '../types'

export function findAgent(ws: Workspace, id: Id): Agent | undefined {
  return ws.agents.find((agent) => agent.id === id)
}

export function findSkill(ws: Workspace, id: Id): Skill | undefined {
  return ws.skills.find((skill) => skill.id === id)
}

export function findLink(ws: Workspace, agentId: Id, skillId: Id): Link | undefined {
  return ws.links.find((link) => link.agentId === agentId && link.skillId === skillId)
}

export function findDelegation(ws: Workspace, from: Id, to: Id): Delegation | undefined {
  return ws.delegations.find(
    (delegation) => delegation.fromAgentId === from && delegation.toAgentId === to,
  )
}

export function delegatesOf(ws: Workspace, agentId: Id): Agent[] {
  return ws.delegations
    .filter((delegation) => delegation.fromAgentId === agentId)
    .flatMap((delegation) => findAgent(ws, delegation.toAgentId) ?? [])
}

export function callersOf(ws: Workspace, agentId: Id): Agent[] {
  return ws.delegations
    .filter((delegation) => delegation.toAgentId === agentId)
    .flatMap((delegation) => findAgent(ws, delegation.fromAgentId) ?? [])
}

export function skillsOfAgent(ws: Workspace, agentId: Id): Skill[] {
  return ws.links
    .filter((link) => link.agentId === agentId)
    .flatMap((link) => findSkill(ws, link.skillId) ?? [])
}

export function agentsOfSkill(ws: Workspace, skillId: Id): Agent[] {
  return ws.links
    .filter((link) => link.skillId === skillId)
    .flatMap((link) => findAgent(ws, link.agentId) ?? [])
}

export function agentSlugs(ws: Workspace, exceptId?: Id): string[] {
  return ws.agents.filter((agent) => agent.id !== exceptId).map((agent) => agent.slug)
}

export function skillSlugs(ws: Workspace, exceptId?: Id): string[] {
  return ws.skills.filter((skill) => skill.id !== exceptId).map((skill) => skill.slug)
}
