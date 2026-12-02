import { describe, expect, it } from 'vitest'
import { createWorkspace } from '../workspaceOps'
import type { Workspace } from '../types'
import { applyOps, checkOps, type ApplyOpsSuccess } from './applyOps'
import { opSchema, type Op } from './opSchema'

function emptyWorkspace(): Workspace {
  const created = createWorkspace('Time')
  if (!created.ok) throw new Error(created.error.message)
  return created.value
}

function ops(...items: unknown[]): Op[] {
  return items.map((item) => opSchema.parse(item))
}

function mustApply(ws: Workspace, batch: Op[]): ApplyOpsSuccess {
  const result = applyOps(ws, batch, { autoLayout: false })
  if (!result.ok) throw new Error(JSON.stringify(result.error))
  return result.value
}

function baseTeam(): Workspace {
  return mustApply(
    emptyWorkspace(),
    ops(
      { op: 'create_agent', name: 'Orquestrador', description: 'Coordena.' },
      { op: 'create_agent', name: 'Revisor', description: 'Revisa.' },
      { op: 'create_agent', name: 'Juiz', description: 'Julga.' },
      { op: 'create_skill', name: 'Concluir etapa', description: 'Fecha a etapa.' },
      { op: 'delegate', from: 'orquestrador', to: 'revisor', step: 1 },
      { op: 'delegate', from: 'orquestrador', to: 'juiz', step: 2 },
      { op: 'link_skill', agent: 'revisor', skill: 'concluir-etapa' },
      { op: 'link_skill', agent: 'juiz', skill: 'concluir-etapa' },
    ),
  ).workspace
}

describe('applyOps com renomes e apagados no lote', () => {
  it('resolve o slug antigo de uma skill renomeada antes no lote', () => {
    const done = mustApply(
      baseTeam(),
      ops(
        { op: 'update_skill', skill: 'concluir-etapa', set: { slug: 'juntar-partes' } },
        { op: 'unlink_skill', agent: 'revisor', skill: 'concluir-etapa' },
      ),
    )
    const skill = done.workspace.skills[0]
    expect(skill?.slug).toBe('juntar-partes')
    expect(done.workspace.links.filter((link) => link.skillId === skill?.id)).toHaveLength(1)
    expect(done.notes).toContain(
      '"concluir-etapa" was renamed to "juntar-partes" in op 0; used the new slug.',
    )
  })

  it('resolve o slug antigo de um agente renomeado e encadeia renomes', () => {
    const done = mustApply(
      baseTeam(),
      ops(
        { op: 'update_agent', agent: 'revisor', set: { slug: 'revisor-a', name: 'Revisor A' } },
        { op: 'update_agent', agent: 'revisor-a', set: { slug: 'revisor-b' } },
        { op: 'update_agent', agent: 'revisor', set: { description: 'Revisa tudo.' } },
      ),
    )
    const agent = done.workspace.agents.find((item) => item.slug === 'revisor-b')
    expect(agent?.description).toBe('Revisa tudo.')
    expect(done.notes).toEqual(['"revisor" was renamed to "revisor-b" in op 0; used the new slug.'])
  })

  it('undelegate de um agente apagado antes vira no-op com nota', () => {
    const done = mustApply(
      baseTeam(),
      ops(
        { op: 'delete_agent', agent: 'juiz' },
        { op: 'undelegate', from: 'orquestrador', to: 'juiz' },
      ),
    )
    expect(done.workspace.agents.map((agent) => agent.slug)).toEqual(['orquestrador', 'revisor'])
    expect(done.notes).toEqual(['"juiz" was deleted in op 0; nothing to remove.'])
  })

  it('unlink_skill de uma skill apagada antes vira no-op com nota', () => {
    const done = mustApply(
      baseTeam(),
      ops(
        { op: 'delete_skill', skill: 'concluir-etapa' },
        { op: 'unlink_skill', agent: 'revisor', skill: 'Concluir etapa' },
      ),
    )
    expect(done.workspace.skills).toHaveLength(0)
    expect(done.notes).toEqual(['"Concluir etapa" was deleted in op 0; nothing to remove.'])
  })

  it('apagado pelo slug antigo depois de renomeado também é reconhecido', () => {
    const done = mustApply(
      baseTeam(),
      ops(
        { op: 'update_agent', agent: 'juiz', set: { slug: 'juiz-final' } },
        { op: 'delete_agent', agent: 'juiz-final' },
        { op: 'undelegate', from: 'orquestrador', to: 'juiz' },
      ),
    )
    expect(done.notes).toContain('"juiz" was deleted in op 1; nothing to remove.')
  })

  it('outros ops com item apagado falham dizendo em qual op ele foi apagado', () => {
    const result = applyOps(
      baseTeam(),
      ops(
        { op: 'delete_agent', agent: 'juiz' },
        { op: 'update_agent', agent: 'juiz', set: { description: 'Nada.' } },
      ),
    )
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.error).toMatchObject({
      index: 1,
      code: 'ref-not-found',
      message: '"juiz" was deleted in op 0.',
    })
  })

  it('referência $ de item criado e apagado no lote cita o op', () => {
    const result = applyOps(
      baseTeam(),
      ops(
        { op: 'create_agent', ref: 'tmp', name: 'Temporário', description: 'Some.' },
        { op: 'delete_agent', agent: '$tmp' },
        { op: 'link_skill', agent: '$tmp', skill: 'concluir-etapa' },
      ),
    )
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.error.message).toBe('"$tmp" was deleted in op 1.')
  })

  it('unlink com referência que nunca existiu continua falhando', () => {
    const result = applyOps(
      baseTeam(),
      ops({ op: 'unlink_skill', agent: 'fantasma', skill: 'concluir-etapa' }),
    )
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.error.code).toBe('ref-not-found')
  })
})

describe('checkOps', () => {
  it('roda o lote inteiro, junta todos os erros e pula só o op que falha', () => {
    const ws = baseTeam()
    const checked = checkOps(
      ws,
      ops(
        { op: 'update_agent', agent: 'fantasma', set: { description: 'x' } },
        { op: 'create_agent', ref: 'novo', name: 'Novo', description: 'Novo.' },
        { op: 'link_skill', agent: '$novo', skill: 'inexistente' },
        { op: 'delegate', from: 'orquestrador', to: '$novo', step: 3 },
        { op: 'update_skill', skill: 'concluir-etapa', edits: [{ oldText: 'nada', newText: 'x' }] },
      ),
    )
    expect(checked.ok).toBe(false)
    expect(checked.errors.map((error) => error.index)).toEqual([0, 2, 4])
    expect(checked.applied).toBe(2)
    expect(checked.created.map((item) => item.slug)).toEqual(['novo'])
    expect(checked.workspace.agents.map((agent) => agent.slug)).toContain('novo')
    expect(checked.workspace.delegations).toHaveLength(3)
    expect(ws.agents).toHaveLength(3)
  })

  it('não deixa nota nem renome de um op que falhou', () => {
    const checked = checkOps(
      baseTeam(),
      ops(
        {
          op: 'update_agent',
          agent: 'revisor',
          set: { slug: 'revisor-a' },
          edits: [{ oldText: 'nao existe', newText: 'x' }],
        },
        { op: 'update_agent', agent: 'revisor', set: { description: 'Ok.' } },
      ),
    )
    expect(checked.errors.map((error) => error.index)).toEqual([0])
    expect(checked.notes).toEqual([])
    expect(checked.workspace.agents.find((agent) => agent.slug === 'revisor')?.description).toBe(
      'Ok.',
    )
  })

  it('lote válido dá ok e o mesmo documento de applyOps', () => {
    const ws = baseTeam()
    const batch = ops({ op: 'update_workflow', set: { description: 'Equipe.' } })
    const checked = checkOps(ws, batch, { autoLayout: false })
    const applied = mustApply(ws, batch)
    expect(checked).toMatchObject({ ok: true, errors: [], applied: 1 })
    expect(checked.workspace).toEqual(applied.workspace)
  })

  it('lote vazio vira erro', () => {
    const checked = checkOps(baseTeam(), [])
    expect(checked.ok).toBe(false)
    expect(checked.errors[0]?.code).toBe('empty-batch')
  })
})
