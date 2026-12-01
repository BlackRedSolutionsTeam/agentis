import { describe, expect, it } from 'vitest'
import {
  agentRole,
  analyzeDelegations,
  delegationStepOf,
  descendantsOf,
  longestChain,
  reachableFrom,
  rootsOf,
} from './delegation'
import { buildTeam } from './teamFixture'

describe('papel derivado', () => {
  it('distingue orquestrador, sub-agente e agente', () => {
    const { ws, ids } = buildTeam(['A', 'B', 'C'], [[0, 1]])
    expect(agentRole(ws, ids[0] ?? '')).toBe('orchestrator')
    expect(agentRole(ws, ids[1] ?? '')).toBe('subagent')
    expect(agentRole(ws, ids[2] ?? '')).toBe('agent')
  })

  it('um sub que também delega continua sub-agente', () => {
    const { ws, ids } = buildTeam(
      ['A', 'B', 'C'],
      [
        [0, 1],
        [1, 2],
      ],
    )
    expect(agentRole(ws, ids[1] ?? '')).toBe('subagent')
    expect(analyzeDelegations(ws).roots).toEqual([ids[0]])
  })

  it('num ciclo sem ninguém de fora todos são sub-agentes e o primeiro é a raiz', () => {
    const { ws, ids } = buildTeam(
      ['A', 'B', 'C'],
      [
        [0, 1],
        [1, 2],
        [2, 0],
      ],
    )
    const analysis = analyzeDelegations(ws)
    ids.forEach((id) => expect(analysis.roles.get(id)).toBe('subagent'))
    expect(analysis.roots).toEqual([ids[0]])
    expect(analysis.cycles).toEqual([ids])
    expect([...analysis.inCycle]).toEqual(ids)
  })

  it('num ciclo acionado por um orquestrador, o orquestrador é a única raiz', () => {
    const { ws, ids } = buildTeam(
      ['Orq', 'A', 'B'],
      [
        [0, 1],
        [1, 2],
        [2, 1],
      ],
    )
    const analysis = analyzeDelegations(ws)
    expect(analysis.roots).toEqual([ids[0]])
    expect(analysis.roles.get(ids[0] ?? '')).toBe('orchestrator')
    expect(analysis.cycles).toEqual([[ids[1], ids[2]]])
  })

  it('ciclo de dois agentes', () => {
    const { ws, ids } = buildTeam(
      ['A', 'B'],
      [
        [0, 1],
        [1, 0],
      ],
    )
    expect(analyzeDelegations(ws).cycles).toEqual([ids])
  })

  it('ignora delegação para o próprio agente e para agente inexistente', () => {
    const { ws, ids } = buildTeam(['A', 'B'], [[0, 1]])
    const dirty = {
      ...ws,
      delegations: [
        ...ws.delegations,
        { id: 'x', fromAgentId: ids[0] ?? '', toAgentId: ids[0] ?? '', createdAt: '' },
        { id: 'y', fromAgentId: ids[1] ?? '', toAgentId: 'fantasma', createdAt: '' },
      ],
    }
    const analysis = analyzeDelegations(dirty)
    expect(analysis.cycles).toEqual([])
    expect(analysis.delegates.get(ids[1] ?? '')).toBeUndefined()
    expect(analysis.height.get(ids[0] ?? '')).toBe(2)
  })
})

describe('altura e nível', () => {
  it('cadeia de 4', () => {
    const { ws, ids } = buildTeam(
      ['A', 'B', 'C', 'D'],
      [
        [0, 1],
        [1, 2],
        [2, 3],
      ],
    )
    const analysis = analyzeDelegations(ws)
    expect(ids.map((id) => analysis.height.get(id))).toEqual([4, 3, 2, 1])
    expect(ids.map((id) => analysis.level.get(id))).toEqual([1, 2, 3, 4])
  })

  it('losango: o nível é o do caminho mais longo', () => {
    const { ws, ids } = buildTeam(
      ['A', 'B', 'C', 'D', 'E'],
      [
        [0, 1],
        [0, 2],
        [1, 3],
        [2, 3],
        [2, 4],
        [4, 3],
      ],
    )
    const analysis = analyzeDelegations(ws)
    expect(analysis.level.get(ids[3] ?? '')).toBe(4)
    expect(analysis.height.get(ids[0] ?? '')).toBe(4)
    expect(longestChain(analysis, ids[0] ?? '')).toEqual([ids[0], ids[2], ids[4], ids[3]])
  })

  it('ciclo no meio da cadeia conta como o número de agentes dele', () => {
    const { ws, ids } = buildTeam(
      ['A', 'B', 'C', 'D'],
      [
        [0, 1],
        [1, 2],
        [2, 1],
        [2, 3],
      ],
    )
    const analysis = analyzeDelegations(ws)
    expect(analysis.height.get(ids[0] ?? '')).toBe(4)
    expect(analysis.level.get(ids[1] ?? '')).toBe(2)
    expect(analysis.level.get(ids[2] ?? '')).toBe(2)
    expect(analysis.level.get(ids[3] ?? '')).toBe(4)
    expect(longestChain(analysis, ids[0] ?? '')).toEqual(ids)
  })

  it('agente isolado tem altura e nível 1', () => {
    const { ws, ids } = buildTeam(['A'], [])
    const analysis = analyzeDelegations(ws)
    expect(analysis.height.get(ids[0] ?? '')).toBe(1)
    expect(analysis.level.get(ids[0] ?? '')).toBe(1)
    expect(analysis.roots).toEqual([])
  })
})

describe('cadeia mais longa e descendentes', () => {
  it('desempata pela ordem de ws.agents e é determinística', () => {
    const { ws, ids } = buildTeam(
      ['A', 'B', 'C'],
      [
        [0, 2],
        [0, 1],
      ],
    )
    const first = longestChain(analyzeDelegations(ws), ids[0] ?? '')
    expect(first).toEqual([ids[0], ids[1]])
    expect(longestChain(analyzeDelegations(ws), ids[0] ?? '')).toEqual(first)
  })

  it('descendentes terminam mesmo com ciclo e não incluem o próprio agente', () => {
    const { ws, ids } = buildTeam(
      ['A', 'B', 'C'],
      [
        [0, 1],
        [1, 2],
        [2, 0],
      ],
    )
    const analysis = analyzeDelegations(ws)
    expect(descendantsOf(analysis, ids[0] ?? '')).toEqual([ids[1], ids[2]])
    expect(descendantsOf(analysis, ids[2] ?? '')).toEqual([ids[0], ids[1]])
  })

  it('descendentes em largura sem repetir', () => {
    const { ws, ids } = buildTeam(
      ['A', 'B', 'C', 'D'],
      [
        [0, 1],
        [0, 2],
        [1, 3],
        [2, 3],
      ],
    )
    expect(descendantsOf(analyzeDelegations(ws), ids[0] ?? '')).toEqual([ids[1], ids[2], ids[3]])
  })
})

describe('raízes e alcance', () => {
  it('lista as raízes e o que cada uma alcança', () => {
    const { ws, ids } = buildTeam(
      ['A', 'B', 'C', 'D'],
      [
        [0, 1],
        [1, 2],
      ],
    )
    const analysis = analyzeDelegations(ws)
    expect(rootsOf(analysis)).toEqual([ids[0]])
    expect(reachableFrom(analysis, ids[0] ?? '')).toEqual([ids[1], ids[2]])
    expect(reachableFrom(analysis, ids[3] ?? '')).toEqual([])
  })

  it('numa raiz de ciclo o alcance inclui a própria raiz', () => {
    const { ws, ids } = buildTeam(
      ['A', 'B'],
      [
        [0, 1],
        [1, 0],
      ],
    )
    const analysis = analyzeDelegations(ws)
    expect(rootsOf(analysis)).toEqual([ids[0]])
    expect(reachableFrom(analysis, ids[0] ?? '')).toEqual([ids[1], ids[0]])
  })
})

describe('desempenho', () => {
  const names = Array.from({ length: 200 }, (_, index) => `Agente ${index}`)

  it('200 agentes em cadeia em menos de 50 ms', () => {
    const edges = names.slice(1).map((_, index) => [index, index + 1] as const)
    const { ws, ids } = buildTeam(names, edges)
    const started = performance.now()
    const analysis = analyzeDelegations(ws)
    expect(performance.now() - started).toBeLessThan(50)
    expect(analysis.height.get(ids[0] ?? '')).toBe(200)
    expect(analysis.level.get(ids[199] ?? '')).toBe(200)
  })

  it('200 agentes num ciclo grande, sem laço infinito', () => {
    const edges = names.map((_, index) => [index, (index + 1) % 200] as const)
    const { ws, ids } = buildTeam(names, edges)
    const started = performance.now()
    const analysis = analyzeDelegations(ws)
    expect(performance.now() - started).toBeLessThan(50)
    expect(analysis.cycles).toHaveLength(1)
    expect(analysis.cycles[0]).toHaveLength(200)
    expect(analysis.height.get(ids[7] ?? '')).toBe(200)
    expect(longestChain(analysis, ids[0] ?? '')).toHaveLength(200)
  })
})

describe('etapa da delegação', () => {
  it('lista os delegados pela etapa, sem etapa no fim e na ordem de criação', () => {
    const { ws, ids } = buildTeam(
      ['Orq', 'Livre', 'Conclusão', 'Revisor'],
      [
        [0, 1],
        [0, 2],
        [0, 3],
      ],
    )
    const steps = new Map([
      [ids[2], 2],
      [ids[3], 1],
    ])
    const staged = {
      ...ws,
      delegations: ws.delegations.map((delegation) => {
        const step = steps.get(delegation.toAgentId)
        return step === undefined ? delegation : { ...delegation, step }
      }),
    }
    const analysis = analyzeDelegations(staged)
    expect(analysis.delegates.get(ids[0] ?? '')).toEqual([ids[3], ids[2], ids[1]])
    expect(delegationStepOf(analysis, ids[0] ?? '', ids[3] ?? '')).toBe(1)
    expect(delegationStepOf(analysis, ids[0] ?? '', ids[1] ?? '')).toBeUndefined()
  })
})
