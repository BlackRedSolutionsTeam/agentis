import { describe, expect, it } from 'vitest'
import { buildTeam, createTestContext } from '@agentis/core/testing'
import {
  type Workspace,
  addAgent,
  addSkill,
  connect,
  createWorkspace,
  updateAgent,
} from '@agentis/core'
import { buildEdges, buildNodes } from './graph'
import { issuesByNode, stableIssues } from './issues'

function sample(): Workspace {
  const ctx = createTestContext()
  const created = createWorkspace('Time', ctx)
  if (!created.ok) throw new Error('workspace')
  const agent = addAgent(created.value, { name: 'A', position: { x: 10, y: 20 } }, ctx)
  if (!agent.ok) throw new Error('agente')
  const skill = addSkill(agent.value.workspace, { name: 'S', position: { x: 300, y: 20 } }, ctx)
  if (!skill.ok) throw new Error('skill')
  const link = connect(skill.value.workspace, agent.value.item.id, skill.value.item.id, ctx)
  if (!link.ok) throw new Error('ligação')
  return link.value.workspace
}

describe('buildNodes', () => {
  it('reaproveita o nó anterior quando posição, seleção e rótulo não mudaram', () => {
    const ws = sample()
    const first = buildNodes(ws, new Set(), [])
    const again = buildNodes({ ...ws, updatedAt: 'outro' }, new Set(), first)
    again.forEach((node, index) => {
      expect(node).toBe(first[index])
    })
  })

  it('cria um nó novo só para o que mudou', () => {
    const ws = sample()
    const agentId = ws.agents[0]?.id ?? ''
    const first = buildNodes(ws, new Set(), [])
    const renamed = updateAgent(ws, agentId, { name: 'Outro' }, createTestContext())
    if (!renamed.ok) throw new Error('renomear')
    const next = buildNodes(renamed.value, new Set(), first)
    const before = first.find((node) => node.id === agentId)
    const after = next.find((node) => node.id === agentId)
    expect(after).not.toBe(before)
    expect(after?.ariaLabel).toContain('Outro')
    const skillBefore = first.find((node) => node.id !== agentId)
    expect(next.find((node) => node.id !== agentId)).toBe(skillBefore)
  })

  it('troca o nó quando a seleção muda', () => {
    const ws = sample()
    const agentId = ws.agents[0]?.id ?? ''
    const first = buildNodes(ws, new Set(), [])
    const next = buildNodes(ws, new Set([agentId]), first)
    expect(next.find((node) => node.id === agentId)?.selected).toBe(true)
  })
})

describe('buildEdges', () => {
  it('separa ligações de skill das delegações, com handles e rótulos', () => {
    const { ws, ids } = buildTeam(['A', 'B'], [[0, 1]], [{ name: 'S', users: [0] }])
    const edges = buildEdges(ws, new Set())
    const link = edges.find((edge) => edge.type === 'energy')
    const delegation = edges.find((edge) => edge.type === 'delegation')
    expect(edges).toHaveLength(2)
    expect(link).toMatchObject({ source: ids[0], sourceHandle: 'out', targetHandle: 'in' })
    expect(delegation).toMatchObject({
      source: ids[0],
      target: ids[1],
      sourceHandle: 'out',
      targetHandle: 'in',
    })
    expect(delegation?.ariaLabel).toBe('Delegação do agente A para o agente B')
    expect(link?.ariaLabel).toBe('Ligação do agente A à skill S')
  })

  it('marca a delegação como selecionada pelo id', () => {
    const { ws } = buildTeam(['A', 'B'], [[0, 1]])
    const id = ws.delegations[0]?.id ?? ''
    expect(buildEdges(ws, new Set([id]))[0]?.selected).toBe(true)
  })
})

describe('rótulo do nó com papel', () => {
  it('inclui o papel e a contagem de delegações e muda quando o papel muda', () => {
    const { ws, ids } = buildTeam(['A', 'B', 'C'], [[0, 1]])
    const byId = new Map(buildNodes(ws, new Set(), []).map((node) => [node.id, node.ariaLabel]))
    expect(byId.get(ids[0] ?? '')).toBe('Agente A, Orquestrador, 0 skills, delega para 1')
    expect(byId.get(ids[1] ?? '')).toBe('Agente B, Sub-agente, 0 skills, delega para 0')
    expect(byId.get(ids[2] ?? '')).toBe('Agente C, Agente, 0 skills, delega para 0')
  })

  it('troca o nó do agente quando uma delegação muda o papel', () => {
    const { ws, ids } = buildTeam(['A', 'B'], [])
    const before = buildNodes(ws, new Set(), [])
    const withDelegation = buildTeam(['A', 'B'], [[0, 1]]).ws
    const after = buildNodes(withDelegation, new Set(), before)
    expect(after.find((node) => node.id === ids[1])).not.toBe(
      before.find((node) => node.id === ids[1]),
    )
  })
})

describe('stableIssues', () => {
  it('mantém a mesma referência quando as pendências não mudaram', () => {
    const ws = sample()
    const previous = issuesByNode(ws)
    expect(previous.size).toBeGreaterThan(0)
    const typed = updateAgent(ws, ws.agents[0]?.id ?? '', { model: 'sonnet' }, createTestContext())
    if (!typed.ok) throw new Error('editar')
    expect(stableIssues(previous, issuesByNode(typed.value))).toBe(previous)
  })

  it('devolve o mapa novo quando as pendências mudaram', () => {
    const ws = sample()
    const previous = issuesByNode(ws)
    const fixed = updateAgent(
      ws,
      ws.agents[0]?.id ?? '',
      { description: 'Quando usar' },
      createTestContext(),
    )
    if (!fixed.ok) throw new Error('editar')
    const next = issuesByNode(fixed.value)
    expect(stableIssues(previous, next)).toBe(next)
  })
})
