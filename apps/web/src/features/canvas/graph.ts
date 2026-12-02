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
export type FlowNode = AgentFlowNode
export type DelegationFlowEdge = Edge<NodeData, 'delegation'>
export type FlowEdge = DelegationFlowEdge

const EMPTY_DATA: NodeData = {}

function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`
}

function unchanged(
  prior: FlowNode,
  position: Position,
  selected: boolean,
  ariaLabel: string,
): boolean {
  return (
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
  for (const link of ws.links) {
    skillCount.set(link.agentId, (skillCount.get(link.agentId) ?? 0) + 1)
  }
  return ws.agents.map((agent): FlowNode => {
    const prior = before.get(agent.id)
    const position = prior?.dragging === true ? prior.position : agent.position
    const role = AGENT_ROLE_LABEL[analysis.roles.get(agent.id) ?? 'agent']
    const subs = analysis.delegates.get(agent.id)?.length ?? 0
    const ariaLabel = `Agente ${agent.name}, ${role}, ${plural(skillCount.get(agent.id) ?? 0, 'skill', 'skills')}, delega para ${subs}`
    const isSelected = selected.has(agent.id)
    if (prior !== undefined && unchanged(prior, position, isSelected, ariaLabel)) return prior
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
}

export function buildEdges(ws: Workspace, selected: ReadonlySet<Id>): FlowEdge[] {
  const agentNames = new Map(ws.agents.map((agent) => [agent.id, agent.name]))
  return ws.delegations.map((delegation): DelegationFlowEdge => ({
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
}
