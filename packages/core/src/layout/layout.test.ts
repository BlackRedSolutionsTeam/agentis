import { describe, expect, it } from 'vitest'
import { withExampleContent } from '../example'
import { createWorkspace } from '../workspaceOps'
import { buildTeam } from '../teamFixture'
import { setDelegationStep } from '../workspaceOps'
import { organizeLayout } from './layout'
import { NODE_SIZE } from './placement'

describe('organizeLayout', () => {
  it('põe agentes numa coluna e skills em outra, sem sobrepor', () => {
    const created = createWorkspace('Teste')
    if (!created.ok) throw new Error('falha de preparação')
    const ws = { ...withExampleContent(created.value), delegations: [] }
    const moves = organizeLayout(ws)
    expect(moves).toHaveLength(ws.agents.length + ws.skills.length)
    const byId = new Map(moves.map((move) => [move.id, move.position]))
    const agentYs = ws.agents
      .map((agent) => byId.get(agent.id)?.y ?? Number.NaN)
      .sort((a, b) => a - b)
    agentYs.slice(1).forEach((y, index) => {
      expect(y - (agentYs[index] ?? 0)).toBeGreaterThanOrEqual(112)
    })
    const skillXs = new Set(ws.skills.map((skill) => byId.get(skill.id)?.x))
    expect(skillXs.size).toBe(1)
    moves.forEach((move) => {
      expect(Number.isFinite(move.position.x)).toBe(true)
      expect(move.position.x % 12).toBe(0)
      expect(move.position.y % 12).toBe(0)
    })
  })

  it('devolve lista vazia sem nós', () => {
    const created = createWorkspace('Vazio')
    if (!created.ok) throw new Error('falha de preparação')
    expect(organizeLayout(created.value)).toEqual([])
  })
})

describe('organizeLayout em camadas', () => {
  function xOf(moves: ReturnType<typeof organizeLayout>, id: string): number {
    return moves.find((move) => move.id === id)?.position.x ?? Number.NaN
  }

  it('põe orquestrador, subs e skills em colunas sucessivas', () => {
    const { ws, ids, skillIds } = buildTeam(
      ['Orq', 'Sub', 'Neto'],
      [
        [0, 1],
        [1, 2],
      ],
      [
        { name: 'S1', users: [1] },
        { name: 'S2', users: [2] },
        { name: 'Solta', users: [] },
      ],
    )
    const moves = organizeLayout(ws)
    const columns = ids.map((id) => xOf(moves, id))
    expect(columns[0]).toBeLessThan(columns[1] ?? 0)
    expect(columns[1]).toBeLessThan(columns[2] ?? 0)
    expect(xOf(moves, skillIds[0] ?? '')).toBeGreaterThan(columns[1] ?? 0)
    expect(xOf(moves, skillIds[1] ?? '')).toBeGreaterThan(columns[2] ?? 0)
    expect(xOf(moves, skillIds[2] ?? '')).toBe(xOf(moves, skillIds[1] ?? ''))
  })

  it('não sobrepõe nós e alinha à grade, mesmo com ciclo', () => {
    const { ws } = buildTeam(
      ['A', 'B', 'C', 'D'],
      [
        [0, 1],
        [1, 2],
        [2, 1],
        [0, 3],
      ],
      [{ name: 'S', users: [1, 2] }],
    )
    const moves = organizeLayout(ws)
    const sizeOf = (id: string) =>
      ws.agents.some((agent) => agent.id === id) ? NODE_SIZE.agent : NODE_SIZE.skill
    moves.forEach((move) => {
      expect(move.position.x % 12).toBe(0)
      expect(move.position.y % 12).toBe(0)
    })
    moves.forEach((a, index) =>
      moves.slice(index + 1).forEach((b) => {
        const apartX = Math.abs(a.position.x - b.position.x) >= NODE_SIZE.agent.width
        const apartY =
          a.position.y + sizeOf(a.id).height <= b.position.y ||
          b.position.y + sizeOf(b.id).height <= a.position.y
        expect(apartX || apartY).toBe(true)
      }),
    )
  })

  it('é determinístico', () => {
    const { ws } = buildTeam(
      ['A', 'B', 'C'],
      [
        [0, 1],
        [0, 2],
      ],
    )
    expect(organizeLayout(ws)).toEqual(organizeLayout(ws))
  })

  it('ordena os sub-agentes irmãos pela etapa da delegação', () => {
    const { ws, ids } = buildTeam(
      ['Orq', 'Conclusão', 'Revisor A', 'Revisor B'],
      [
        [0, 1],
        [0, 2],
        [0, 3],
      ],
    )
    const stepOf = new Map([
      [ids[1], 2],
      [ids[2], 1],
      [ids[3], 1],
    ])
    const staged = ws.delegations.reduce((current, delegation) => {
      const result = setDelegationStep(
        current,
        delegation.id,
        stepOf.get(delegation.toAgentId) ?? null,
      )
      if (!result.ok) throw new Error('falha de preparação')
      return result.value
    }, ws)
    const moves = organizeLayout(staged)
    const yOf = (id: string | undefined) =>
      moves.find((move) => move.id === id)?.position.y ?? Number.NaN
    expect(yOf(ids[2])).toBeLessThan(yOf(ids[1]))
    expect(yOf(ids[3])).toBeLessThan(yOf(ids[1]))
  })
})
