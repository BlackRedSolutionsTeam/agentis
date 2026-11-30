import { describe, expect, it } from 'vitest'
import {
  addAgent,
  addSkill,
  connect,
  createWorkspace,
  delegate,
  type Added,
  type Workspace,
} from '@agentis/core'
import { buildTeam } from '@agentis/core/testing'
import { delegationClosesCycle, resolveConnection } from './connectionRules'

function unwrap<T>(
  result: { ok: true; value: Added<T> } | { ok: false; error: unknown },
): Added<T> {
  if (!result.ok) throw new Error('falha de preparação')
  return result.value
}

function setup(): { ws: Workspace; a1: string; a2: string; s1: string; s2: string } {
  const created = createWorkspace('Teste')
  if (!created.ok) throw new Error('falha de preparação')
  const a1 = unwrap(addAgent(created.value))
  const a2 = unwrap(addAgent(a1.workspace))
  const s1 = unwrap(addSkill(a2.workspace))
  const s2 = unwrap(addSkill(s1.workspace))
  return { ws: s2.workspace, a1: a1.item.id, a2: a2.item.id, s1: s1.item.id, s2: s2.item.id }
}

describe('resolveConnection', () => {
  it('aceita agente para skill', () => {
    const { ws, a1, s1 } = setup()
    expect(resolveConnection(ws, { source: a1, target: s1 })).toEqual({
      ok: true,
      kind: 'link',
      agentId: a1,
      skillId: s1,
    })
  })

  it('normaliza o sentido contrário (skill para agente)', () => {
    const { ws, a1, s1 } = setup()
    expect(resolveConnection(ws, { source: s1, target: a1 })).toEqual({
      ok: true,
      kind: 'link',
      agentId: a1,
      skillId: s1,
    })
  })

  it('aceita agente para agente como delegação, no sentido de source para target', () => {
    const { ws, a1, a2 } = setup()
    expect(resolveConnection(ws, { source: a1, target: a2 })).toEqual({
      ok: true,
      kind: 'delegation',
      fromAgentId: a1,
      toAgentId: a2,
    })
    expect(resolveConnection(ws, { source: a2, target: a1 })).toMatchObject({
      kind: 'delegation',
      fromAgentId: a2,
      toAgentId: a1,
    })
  })

  it('recusa a auto-ligação do agente', () => {
    const { ws, a1 } = setup()
    expect(resolveConnection(ws, { source: a1, target: a1 })).toEqual({ ok: false, reason: 'self' })
  })

  it('recusa skill com skill', () => {
    const { ws, s1, s2 } = setup()
    expect(resolveConnection(ws, { source: s1, target: s2 })).toEqual({
      ok: false,
      reason: 'skill-to-skill',
    })
    expect(resolveConnection(ws, { source: s1, target: s1 })).toEqual({
      ok: false,
      reason: 'skill-to-skill',
    })
  })

  it('recusa o par que já está ligado nos dois sentidos de arrasto', () => {
    const { ws, a1, s1 } = setup()
    const linked = unwrap(connect(ws, a1, s1)).workspace
    const expected = { ok: false, reason: 'duplicate', kind: 'link' }
    expect(resolveConnection(linked, { source: a1, target: s1 })).toEqual(expected)
    expect(resolveConnection(linked, { source: s1, target: a1 })).toEqual(expected)
  })

  it('recusa delegação repetida, mas aceita o sentido contrário', () => {
    const { ws, a1, a2 } = setup()
    const delegated = unwrap(delegate(ws, a1, a2)).workspace
    expect(resolveConnection(delegated, { source: a1, target: a2 })).toEqual({
      ok: false,
      reason: 'duplicate',
      kind: 'delegation',
    })
    expect(resolveConnection(delegated, { source: a2, target: a1 })).toMatchObject({
      ok: true,
      kind: 'delegation',
    })
  })

  it('recusa nó inexistente', () => {
    const { ws, a1 } = setup()
    expect(resolveConnection(ws, { source: a1, target: 'nada' })).toEqual({
      ok: false,
      reason: 'missing',
    })
    expect(resolveConnection(ws, { source: 'nada', target: 'nada' })).toEqual({
      ok: false,
      reason: 'missing',
    })
  })
})

describe('delegationClosesCycle', () => {
  it('detecta o sentido que fecha um ciclo', () => {
    const { ws, ids } = buildTeam(
      ['A', 'B', 'C'],
      [
        [0, 1],
        [1, 2],
      ],
    )
    expect(delegationClosesCycle(ws, ids[2] ?? '', ids[0] ?? '')).toBe(true)
    expect(delegationClosesCycle(ws, ids[0] ?? '', ids[2] ?? '')).toBe(false)
  })
})
