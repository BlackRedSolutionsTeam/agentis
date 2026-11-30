import type { Workspace } from '../types'
import type { AgentFileError } from './errors'
import { agentFileError } from './errorMessages'

function repeated(values: readonly string[]): string[] {
  const seen = new Set<string>()
  const repeats = new Set<string>()
  for (const value of values) {
    if (seen.has(value)) repeats.add(value)
    seen.add(value)
  }
  return [...repeats]
}

function duplicatedIds(ws: Workspace): AgentFileError[] {
  const ids = [
    ...ws.agents.map((item) => item.id),
    ...ws.skills.map((item) => item.id),
    ...ws.links.map((item) => item.id),
    ...ws.delegations.map((item) => item.id),
    ...ws.skills.flatMap((skill) => skill.files.map((file) => file.id)),
  ]
  return repeated(ids).map((id) => agentFileError('id-duplicado', { id }))
}

function duplicatedSlugs(ws: Workspace): AgentFileError[] {
  const agents = repeated(ws.agents.map((item) => item.slug)).map((slug) =>
    agentFileError('slug-duplicado', { tipo: 'agentes', slug }),
  )
  const skills = repeated(ws.skills.map((item) => item.slug)).map((slug) =>
    agentFileError('slug-duplicado', { tipo: 'skills', slug }),
  )
  return [...agents, ...skills]
}

function orphanLinks(ws: Workspace): AgentFileError[] {
  const agentIds = new Set(ws.agents.map((item) => item.id))
  const skillIds = new Set(ws.skills.map((item) => item.id))
  return ws.links.flatMap((link): AgentFileError[] => {
    const errors: AgentFileError[] = []
    if (!agentIds.has(link.agentId)) {
      errors.push(agentFileError('ligacao-orfa', { alvo: 'um agente', id: link.agentId }))
    }
    if (!skillIds.has(link.skillId)) {
      errors.push(agentFileError('ligacao-orfa', { alvo: 'uma skill', id: link.skillId }))
    }
    return errors
  })
}

function duplicatedLinks(ws: Workspace): AgentFileError[] {
  const keys = ws.links.map((link) => `${link.agentId}\u0000${link.skillId}`)
  return repeated(keys).flatMap((key): AgentFileError[] => {
    const [agentId, skillId] = key.split('\u0000')
    const agent = ws.agents.find((item) => item.id === agentId)
    const skill = ws.skills.find((item) => item.id === skillId)
    if (agent === undefined || skill === undefined) return []
    return [agentFileError('ligacao-duplicada', { agente: agent.name, skill: skill.name })]
  })
}

function orphanDelegations(ws: Workspace): AgentFileError[] {
  const agentIds = new Set(ws.agents.map((item) => item.id))
  return ws.delegations.flatMap((delegation): AgentFileError[] => {
    const errors: AgentFileError[] = []
    if (!agentIds.has(delegation.fromAgentId)) {
      errors.push(
        agentFileError('delegacao-orfa', { alvo: 'agente de origem', id: delegation.fromAgentId }),
      )
    }
    if (!agentIds.has(delegation.toAgentId)) {
      errors.push(
        agentFileError('delegacao-orfa', { alvo: 'agente de destino', id: delegation.toAgentId }),
      )
    }
    return errors
  })
}

function selfDelegations(ws: Workspace): AgentFileError[] {
  return ws.delegations.flatMap((delegation): AgentFileError[] => {
    if (delegation.fromAgentId !== delegation.toAgentId) return []
    const agent = ws.agents.find((item) => item.id === delegation.fromAgentId)
    return agent === undefined ? [] : [agentFileError('delegacao-propria', { agente: agent.name })]
  })
}

function duplicatedDelegations(ws: Workspace): AgentFileError[] {
  const keys = ws.delegations.map(
    (delegation) => `${delegation.fromAgentId}\u0000${delegation.toAgentId}`,
  )
  return repeated(keys).flatMap((key): AgentFileError[] => {
    const [fromId, toId] = key.split('\u0000')
    const from = ws.agents.find((item) => item.id === fromId)
    const to = ws.agents.find((item) => item.id === toId)
    if (from === undefined || to === undefined) return []
    return [agentFileError('delegacao-duplicada', { de: from.name, para: to.name })]
  })
}

function duplicatedFiles(ws: Workspace): AgentFileError[] {
  return ws.skills.flatMap((skill) =>
    repeated(skill.files.map((file) => file.path.toLowerCase())).map((path) =>
      agentFileError('arquivo-duplicado', { skill: skill.name, caminho: path }),
    ),
  )
}

export function checkIntegrity(ws: Workspace): AgentFileError[] {
  return [
    ...duplicatedIds(ws),
    ...duplicatedSlugs(ws),
    ...orphanLinks(ws),
    ...duplicatedLinks(ws),
    ...orphanDelegations(ws),
    ...selfDelegations(ws),
    ...duplicatedDelegations(ws),
    ...duplicatedFiles(ws),
  ]
}
