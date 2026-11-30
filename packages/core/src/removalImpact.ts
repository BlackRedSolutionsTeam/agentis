import {
  agentsOfSkill,
  callersOf,
  delegatesOf,
  findAgent,
  findSkill,
  skillsOfAgent,
} from './ops/queries'
import type { Id, Workspace } from './types'

export interface RemovalImpact {
  kind: 'agent' | 'skill'
  id: Id
  name: string
  linkedNames: string[]
  delegateNames: string[]
  callerNames: string[]
  message: string | null
}

function listNames(names: readonly string[]): string {
  return names.join(', ')
}

export function describeSkillRemoval(ws: Workspace, id: Id): RemovalImpact | null {
  const skill = findSkill(ws, id)
  if (skill === undefined) return null
  const linkedNames = agentsOfSkill(ws, id).map((agent) => agent.name)
  const count = linkedNames.length
  const message =
    count === 0
      ? null
      : `Ligada a ${count} ${count === 1 ? 'agente' : 'agentes'}: ${listNames(linkedNames)}.`
  return {
    kind: 'skill',
    id,
    name: skill.name,
    linkedNames,
    delegateNames: [],
    callerNames: [],
    message,
  }
}

function agentCountLabel(count: number): string {
  return count === 1 ? 'agente' : 'agentes'
}

export function describeAgentRemoval(ws: Workspace, id: Id): RemovalImpact | null {
  const agent = findAgent(ws, id)
  if (agent === undefined) return null
  const linkedNames = skillsOfAgent(ws, id).map((skill) => skill.name)
  const delegateNames = delegatesOf(ws, id).map((item) => item.name)
  const callerNames = callersOf(ws, id).map((item) => item.name)
  const parts = [
    linkedNames.length === 0
      ? null
      : `Ligado a ${linkedNames.length} ${linkedNames.length === 1 ? 'skill' : 'skills'}: ${listNames(linkedNames)}.`,
    delegateNames.length === 0
      ? null
      : `Delega para ${delegateNames.length} ${agentCountLabel(delegateNames.length)}: ${listNames(delegateNames)}.`,
    callerNames.length === 0
      ? null
      : `Acionado por ${callerNames.length} ${agentCountLabel(callerNames.length)}: ${listNames(callerNames)}.`,
  ].filter((part): part is string => part !== null)
  return {
    kind: 'agent',
    id,
    name: agent.name,
    linkedNames,
    delegateNames,
    callerNames,
    message: parts.length === 0 ? null : parts.join(' '),
  }
}
