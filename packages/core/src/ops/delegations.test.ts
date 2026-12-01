import { describe, expect, it } from 'vitest'
import { LIMITS } from '../limits'
import { buildTeam } from '../teamFixture'
import { delegate, setDelegationStep, undelegate, undelegatePair } from './delegations'
import { createTestContext } from './testContext'
import { callersOf, delegatesOf, findDelegation } from './queries'

describe('delegate', () => {
  it('liga um agente a outro, dirigido', () => {
    const { ws, ids } = buildTeam(['A', 'B'], [])
    const result = delegate(ws, ids[0] ?? '', ids[1] ?? '', createTestContext())
    if (!result.ok) throw new Error('esperava sucesso')
    expect(result.value.workspace.delegations).toHaveLength(1)
    expect(result.value.item).toMatchObject({ fromAgentId: ids[0], toAgentId: ids[1] })
    expect(delegatesOf(result.value.workspace, ids[0] ?? '').map((agent) => agent.name)).toEqual([
      'B',
    ])
    expect(callersOf(result.value.workspace, ids[1] ?? '').map((agent) => agent.name)).toEqual([
      'A',
    ])
  })

  it('recusa a delegação para o próprio agente', () => {
    const { ws, ids } = buildTeam(['A'], [])
    const result = delegate(ws, ids[0] ?? '', ids[0] ?? '')
    expect(result).toMatchObject({
      ok: false,
      error: {
        code: 'delegation-self',
        message: 'Um agente não pode delegar para ele mesmo.',
      },
    })
  })

  it('recusa a delegação repetida no mesmo sentido', () => {
    const { ws, ids } = buildTeam(['A', 'B'], [[0, 1]])
    expect(delegate(ws, ids[0] ?? '', ids[1] ?? '')).toMatchObject({
      ok: false,
      error: { code: 'delegation-duplicated', message: 'Já delega.' },
    })
  })

  it('permite o sentido contrário, que forma ciclo', () => {
    const { ws, ids } = buildTeam(['A', 'B'], [[0, 1]])
    const result = delegate(ws, ids[1] ?? '', ids[0] ?? '')
    expect(result.ok && result.value.workspace.delegations).toHaveLength(2)
  })

  it('dá not-found para agente inexistente, de origem ou de destino', () => {
    const { ws, ids } = buildTeam(['A'], [])
    expect(delegate(ws, ids[0] ?? '', 'fantasma')).toMatchObject({
      ok: false,
      error: { code: 'not-found' },
    })
    expect(delegate(ws, 'fantasma', ids[0] ?? '')).toMatchObject({
      ok: false,
      error: { code: 'not-found' },
    })
  })

  it('respeita o limite de delegações', () => {
    const { ws, ids } = buildTeam(['A', 'B'], [])
    const full = {
      ...ws,
      delegations: Array.from({ length: LIMITS.delegations }, (_, index) => ({
        id: `d-${index}`,
        fromAgentId: 'x',
        toAgentId: 'y',
        createdAt: '',
      })),
    }
    expect(delegate(full, ids[0] ?? '', ids[1] ?? '')).toMatchObject({
      ok: false,
      error: { code: 'limit-delegations' },
    })
  })

  it('não altera o workspace original', () => {
    const { ws, ids } = buildTeam(['A', 'B'], [])
    delegate(ws, ids[0] ?? '', ids[1] ?? '')
    expect(ws.delegations).toEqual([])
  })
})

describe('undelegate', () => {
  it('remove pelo id', () => {
    const { ws } = buildTeam(['A', 'B'], [[0, 1]])
    const result = undelegate(ws, ws.delegations[0]?.id ?? '')
    expect(result.ok && result.value.delegations).toEqual([])
  })

  it('remove pelo par e recusa o que não existe', () => {
    const { ws, ids } = buildTeam(['A', 'B'], [[0, 1]])
    const removed = undelegatePair(ws, ids[0] ?? '', ids[1] ?? '')
    expect(removed.ok && removed.value.delegations).toEqual([])
    expect(undelegatePair(ws, ids[1] ?? '', ids[0] ?? '')).toMatchObject({
      ok: false,
      error: { code: 'not-found' },
    })
    expect(undelegate(ws, 'nada')).toMatchObject({ ok: false, error: { code: 'not-found' } })
  })

  it('encontra a delegação só no sentido certo', () => {
    const { ws, ids } = buildTeam(['A', 'B'], [[0, 1]])
    expect(findDelegation(ws, ids[0] ?? '', ids[1] ?? '')).toBeDefined()
    expect(findDelegation(ws, ids[1] ?? '', ids[0] ?? '')).toBeUndefined()
  })
})

describe('setDelegationStep', () => {
  it('grava, troca e limpa a etapa', () => {
    const { ws } = buildTeam(['A', 'B'], [[0, 1]])
    const id = ws.delegations[0]?.id ?? ''
    const staged = setDelegationStep(ws, id, 2)
    if (!staged.ok) throw new Error('esperava sucesso')
    expect(staged.value.delegations[0]?.step).toBe(2)
    const cleared = setDelegationStep(staged.value, id, null)
    if (!cleared.ok) throw new Error('esperava sucesso')
    expect(cleared.value.delegations[0]).not.toHaveProperty('step')
  })

  it('devolve o mesmo workspace quando a etapa não muda', () => {
    const { ws } = buildTeam(['A', 'B'], [[0, 1]])
    expect(setDelegationStep(ws, ws.delegations[0]?.id ?? '', null)).toEqual({
      ok: true,
      value: ws,
    })
  })

  it('recusa etapa fora do intervalo e delegação inexistente', () => {
    const { ws } = buildTeam(['A', 'B'], [[0, 1]])
    const id = ws.delegations[0]?.id ?? ''
    expect(setDelegationStep(ws, id, 0)).toMatchObject({
      ok: false,
      error: { code: 'delegation-step-invalid' },
    })
    expect(setDelegationStep(ws, id, LIMITS.delegationStep + 1)).toMatchObject({ ok: false })
    expect(setDelegationStep(ws, id, 1.5)).toMatchObject({ ok: false })
    expect(setDelegationStep(ws, 'x', 1)).toMatchObject({ ok: false, error: { code: 'not-found' } })
  })
})
