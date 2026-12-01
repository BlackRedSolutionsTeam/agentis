import type { Edge, Node } from '@xyflow/react'
import {
  AGENT_ROLE_LABEL,
  analyzeDelegations,
  type DelegationAnalysis,
  type Id,
  type Position,
  type Workspace,
} from '@agentis/core'

export type NodeData = Record<string, never>
export type AgentFlowNode = Node<NodeData, 'agent'>
export type SkillFlowNode = Node<NodeData, 'skill'>
export type FlowNode = AgentFlowNode | SkillFlowNode
export type EnergyFlowEdge = Edge<NodeData, 'energy'>
export type DelegationFlowEdge = Edge<NodeData, 'delegation'>
export type FlowEdge = EnergyFlowEdge | DelegationFlowEdge

const EMPTY_DATA: NodeData = {}

function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`
}

function unchanged(
  prior: FlowNode,
  type: FlowNode['type'],
  position: Position,
  selected: boolean,
  ariaLabel: string,
): boolean {
  return (
    prior.type === type &&
    prior.position.x === position.x &&
    prior.position.y === position.y &&
    (prior.selected ?? false) === selected &&
    prior.ariaLabel === ariaLabel
  )
}

export function buildNodes(
  ws: Workspace,
  selected: ReadonlySet<Id>,
  previous: readonly FlowNode[],
  analysis: DelegationAnalysis = analyzeDelegations(ws),
): FlowNode[] {
  const before = new Map(previous.map((node) => [node.id, node]))
  const skillCount = new Map<Id, number>()
  const agentCount = new Map<Id, number>()
  for (const link of ws.links) {
    skillCount.set(link.agentId, (skillCount.get(link.agentId) ?? 0) + 1)
    agentCount.set(link.skillId, (agentCount.get(link.skillId) ?? 0) + 1)
  }
  const agents = ws.agents.map((agent): FlowNode => {
    const prior = before.get(agent.id)
    const position = prior?.dragging === true ? prior.position : agent.position
    const role = AGENT_ROLE_LABEL[analysis.roles.get(agent.id) ?? 'agent']
    const subs = analysis.delegates.get(agent.id)?.length ?? 0
    const ariaLabel = `Agente ${agent.name}, ${role}, ${plural(skillCount.get(agent.id) ?? 0, 'skill', 'skills')}, delega para ${subs}`
    const isSelected = selected.has(agent.id)
    if (prior !== undefined && unchanged(prior, 'agent', position, isSelected, ariaLabel))
      return prior
    return {
      ...prior,
      id: agent.id,
      type: 'agent',
      position,
      data: EMPTY_DATA,
      selected: isSelected,
      ariaLabel,
    }
  })
  const skills = ws.skills.map((skill): FlowNode => {
    const prior = before.get(skill.id)
    const position = prior?.dragging === true ? prior.position : skill.position
    const users = agentCount.get(skill.id) ?? 0
    const ariaLabel = `Skill ${skill.name}, usada por ${plural(users, 'agente', 'agentes')}`
    const isSelected = selected.has(skill.id)
    if (prior !== undefined && unchanged(prior, 'skill', position, isSelected, ariaLabel))
      return prior
    return {
      ...prior,
      id: skill.id,
      type: 'skill',
      position,
      data: EMPTY_DATA,
      selected: isSelected,
      ariaLabel,
    }
  })
  return [...skills, ...agents]
}

export function buildEdges(ws: Workspace, selected: ReadonlySet<Id>): FlowEdge[] {
  const agentNames = new Map(ws.agents.map((agent) => [agent.id, agent.name]))
  const skillNames = new Map(ws.skills.map((skill) => [skill.id, skill.name]))
  const links = ws.links.map((link): EnergyFlowEdge => ({
    id: link.id,
    source: link.agentId,
    target: link.skillId,
    sourceHandle: 'out',
    targetHandle: 'in',
    type: 'energy',
    data: EMPTY_DATA,
    selected: selected.has(link.id),
    ariaLabel: `Ligação do agente ${agentNames.get(link.agentId) ?? ''} à skill ${skillNames.get(link.skillId) ?? ''}`,
  }))
  const delegations = ws.delegations.map((delegation): DelegationFlowEdge => ({
    id: delegation.id,
    source: delegation.fromAgentId,
    target: delegation.toAgentId,
    sourceHandle: 'out',
    targetHandle: 'in',
    type: 'delegation',
    data: EMPTY_DATA,
    selected: selected.has(delegation.id),
    ariaLabel: `Delegação do agente ${agentNames.get(delegation.fromAgentId) ?? ''} para o agente ${agentNames.get(delegation.toAgentId) ?? ''}${delegation.step === undefined ? '' : `, etapa ${delegation.step}`}`,
  }))
  return [...links, ...delegations]
}
