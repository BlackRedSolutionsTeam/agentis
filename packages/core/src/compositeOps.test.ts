import { describe, expect, it } from 'vitest'
import { hasBlockingIssues, validateWorkspace } from './validateWorkspace'
import type { Workspace } from './types'
import { createWorkspace } from './workspaceOps'
import {
  addDelegator,
  addLinkedAgent,
  addLinkedSkill,
  addSubAgent,
  duplicateNodes,
  edgesTouching,
  linksTouching,
  removeNodesAndLinks,
} from './compositeOps'
import { analyzeDelegations, longestChain } from './delegation'
import { buildTeam } from './teamFixture'
import { withExampleContent } from './example'

function example(): Workspace {
  const created = createWorkspace('Exemplo')
  if (!created.ok) throw new Error('falha de preparação')
  return withExampleContent(created.value)
}

describe('withExampleContent', () => {
  it('cria 4 agentes, 6 skills, ligações e delegações que passam na validação de exportação', () => {
    const ws = example()
    expect(ws.agents).toHaveLength(4)
    expect(ws.skills).toHaveLength(6)
    expect(ws.links).toHaveLength(8)
    expect(ws.delegations).toHaveLength(3)
    expect(hasBlockingIssues(validateWorkspace(ws))).toBe(false)
  })

  it('monta orquestrador, sub-agente e sub-agente do sub-agente', () => {
    const ws = example()
    const analysis = analyzeDelegations(ws)
    const roleOf = (name: string) =>
      analysis.roles.get(ws.agents.find((agent) => agent.name === name)?.id ?? '')
    expect(roleOf('Coordenador')).toBe('orchestrator')
    expect(roleOf('Revisor de Código')).toBe('subagent')
    expect(roleOf('Analista de Testes')).toBe('subagent')
    const [root] = analysis.roots
    expect(longestChain(analysis, root ?? '')).toHaveLength(3)
  })

  it('compartilha uma skill entre agentes', () => {
    const ws = example()
    const shared = ws.skills.filter(
      (skill) => ws.links.filter((link) => link.skillId === skill.id).length > 1,
    )
    expect(shared.length).toBeGreaterThan(0)
  })
})

describe('removeNodesAndLinks', () => {
  it('remove o nó e as ligações dele num só passo, sem tocar nas outras skills', () => {
    const ws = example()
    const agent = ws.agents.find((item) => item.name === 'Revisor de Código')
    if (agent === undefined) throw new Error('falha de preparação')
    const touched = linksTouching(ws, [agent.id], [])
    const next = removeNodesAndLinks(ws, [agent.id], [])
    expect(next.agents).toHaveLength(3)
    expect(next.skills).toHaveLength(6)
    const ownLinks = ws.links.filter((link) => link.agentId === agent.id).length
    expect(touched).toHaveLength(ownLinks + 2)
    expect(next.links).toHaveLength(ws.links.length - ownLinks)
    expect(next.delegations).toHaveLength(1)
    expect(next.links.some((link) => link.agentId === agent.id)).toBe(false)
  })

  it('remove só a ligação pedida', () => {
    const ws = example()
    const link = ws.links[0]
    if (link === undefined) throw new Error('falha de preparação')
    const next = removeNodesAndLinks(ws, [], [link.id])
    expect(next.links).toHaveLength(ws.links.length - 1)
    expect(next.agents).toHaveLength(ws.agents.length)
  })
})

describe('duplicateNodes', () => {
  it('duplicar agente copia as ligações e desloca 32 px', () => {
    const ws = example()
    const agent = ws.agents[0]
    if (agent === undefined) throw new Error('falha de preparação')
    const result = duplicateNodes(ws, [agent.id])
    if (!result.ok) throw new Error('falha esperada ausente')
    const copy = result.value.workspace.agents.find((item) => item.id === result.value.nodeIds[0])
    expect(copy?.name).toBe(`${agent.name} (cópia)`)
    expect(copy?.position).toEqual({ x: agent.position.x + 32, y: agent.position.y + 32 })
    expect(result.value.linkIds).toHaveLength(ws.links.filter((l) => l.agentId === agent.id).length)
    expect(result.value.workspace.skills).toHaveLength(ws.skills.length)
  })

  it('duplicar skill copia arquivos de apoio e não copia ligações', () => {
    const ws = example()
    const skill = ws.skills.find((item) => item.files.length > 0)
    if (skill === undefined) throw new Error('falha de preparação')
    const result = duplicateNodes(ws, [skill.id])
    if (!result.ok) throw new Error('falha esperada ausente')
    const copy = result.value.workspace.skills.find((item) => item.id === result.value.nodeIds[0])
    expect(copy?.files.map((file) => file.path)).toEqual(skill.files.map((file) => file.path))
    expect(result.value.linkIds).toEqual([])
    expect(result.value.workspace.links).toHaveLength(ws.links.length)
  })

  it('recusa quando não há nada para duplicar', () => {
    const ws = example()
    expect(duplicateNodes(ws, ['nada']).ok).toBe(false)
  })
})

describe('delegações em operações compostas', () => {
  it('remover um agente tira as ligações e as delegações dele num passo só', () => {
    const { ws, ids } = buildTeam(
      ['A', 'B', 'C'],
      [
        [0, 1],
        [1, 2],
      ],
      [{ name: 'S', users: [1] }],
    )
    const touched = edgesTouching(ws, [ids[1] ?? ''], [])
    expect(touched).toHaveLength(3)
    expect(linksTouching).toBe(edgesTouching)
    const next = removeNodesAndLinks(ws, [ids[1] ?? ''], [])
    expect(next.delegations).toEqual([])
    expect(next.links).toEqual([])
    expect(next.agents).toHaveLength(2)
  })

  it('remover só a delegação pelo id', () => {
    const { ws } = buildTeam(
      ['A', 'B', 'C'],
      [
        [0, 1],
        [1, 2],
      ],
    )
    const next = removeNodesAndLinks(ws, [], [ws.delegations[0]?.id ?? ''])
    expect(next.delegations).toHaveLength(1)
    expect(next.agents).toHaveLength(3)
  })

  it('duplicar um agente copia as delegações de saída, não as de entrada', () => {
    const { ws, ids } = buildTeam(
      ['A', 'B', 'C'],
      [
        [0, 1],
        [1, 2],
      ],
    )
    const result = duplicateNodes(ws, [ids[1] ?? ''])
    if (!result.ok) throw new Error('falha esperada ausente')
    const copyId = result.value.nodeIds[0]
    expect(result.value.delegationIds).toHaveLength(1)
    const added = result.value.workspace.delegations.filter((item) => item.fromAgentId === copyId)
    expect(added.map((item) => item.toAgentId)).toEqual([ids[2]])
    expect(result.value.workspace.delegations.some((item) => item.toAgentId === copyId)).toBe(false)
  })

  it('duplicar origem e destino juntos aponta para a cópia', () => {
    const { ws, ids } = buildTeam(['A', 'B'], [[0, 1]])
    const result = duplicateNodes(ws, [ids[0] ?? '', ids[1] ?? ''])
    if (!result.ok) throw new Error('falha esperada ausente')
    const [copyA, copyB] = result.value.nodeIds
    expect(
      result.value.workspace.delegations.some(
        (item) => item.fromAgentId === copyA && item.toAgentId === copyB,
      ),
    ).toBe(true)
  })
})

describe('criar já ligado', () => {
  it('addSubAgent cria o agente e a delegação juntos, à direita da origem', () => {
    const { ws, ids } = buildTeam(['A'], [])
    const result = addSubAgent(ws, ids[0] ?? '', { name: 'Novo sub-agente' })
    if (!result.ok) throw new Error('esperava sucesso')
    expect(result.value.workspace.agents).toHaveLength(2)
    expect(result.value.workspace.delegations).toEqual([
      expect.objectContaining({
        id: result.value.edgeId,
        fromAgentId: ids[0],
        toAgentId: result.value.nodeId,
      }),
    ])
    const origin = ws.agents[0]?.position
    const created = result.value.workspace.agents.find((agent) => agent.id === result.value.nodeId)
    expect(created?.position.x).toBeGreaterThan((origin?.x ?? 0) + 248)
  })

  it('addSubAgent não sobrepõe outro nó', () => {
    const { ws, ids } = buildTeam(['A'], [])
    const first = addSubAgent(ws, ids[0] ?? '')
    if (!first.ok) throw new Error('esperava sucesso')
    const second = addSubAgent(first.value.workspace, ids[0] ?? '')
    if (!second.ok) throw new Error('esperava sucesso')
    const positions = second.value.workspace.agents.map(
      (agent) => `${agent.position.x},${agent.position.y}`,
    )
    expect(new Set(positions).size).toBe(3)
  })

  it('addDelegator cria um agente que delega para o existente', () => {
    const { ws, ids } = buildTeam(['A'], [])
    const result = addDelegator(ws, ids[0] ?? '')
    if (!result.ok) throw new Error('esperava sucesso')
    expect(result.value.workspace.delegations[0]).toMatchObject({
      fromAgentId: result.value.nodeId,
      toAgentId: ids[0],
    })
  })

  it('addLinkedSkill cria a skill já ligada ao agente', () => {
    const { ws, ids } = buildTeam(['A'], [])
    const result = addLinkedSkill(ws, ids[0] ?? '', { name: 'Nova skill' })
    if (!result.ok) throw new Error('esperava sucesso')
    expect(result.value.workspace.links[0]).toMatchObject({
      agentId: ids[0],
      id: result.value.edgeId,
    })
    expect(result.value.workspace.skills).toHaveLength(1)
  })

  it('addLinkedAgent cria um agente já ligado à skill, à esquerda dela', () => {
    const { ws, skillIds } = buildTeam(['A'], [], [{ name: 'S', users: [] }])
    const result = addLinkedAgent(ws, skillIds[0] ?? '', { name: 'Novo agente' })
    if (!result.ok) throw new Error('esperava sucesso')
    expect(result.value.workspace.links[0]).toMatchObject({
      agentId: result.value.nodeId,
      skillId: skillIds[0],
    })
    expect(addLinkedAgent(ws, 'fantasma').ok).toBe(false)
  })

  it('não altera nada quando a origem não existe ou o limite é atingido', () => {
    const { ws } = buildTeam(['A'], [])
    expect(addSubAgent(ws, 'fantasma')).toMatchObject({ ok: false, error: { code: 'not-found' } })
    expect(addDelegator(ws, 'fantasma').ok).toBe(false)
    expect(addLinkedSkill(ws, 'fantasma').ok).toBe(false)
    const full = buildTeam(
      Array.from({ length: 200 }, (_, index) => `Agente ${index}`),
      [],
    )
    const result = addSubAgent(full.ws, full.ids[0] ?? '')
    expect(result).toMatchObject({ ok: false, error: { code: 'limit-agents' } })
  })
})
