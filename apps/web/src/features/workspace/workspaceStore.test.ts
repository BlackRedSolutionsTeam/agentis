import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createTestContext } from '@agentis/core/testing'
import { createWorkspace } from '@agentis/core'
import { useWorkspaceStore } from './workspaceStore'

function openEmpty(): void {
  const created = createWorkspace('Time', createTestContext())
  if (!created.ok) throw new Error('workspace')
  useWorkspaceStore.getState().open(created.value)
}

const state = () => useWorkspaceStore.getState()

describe('workspaceStore', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-11-30T12:00:00Z'))
    state().close()
    openEmpty()
    return () => {
      vi.useRealTimers()
    }
  })

  it('grava as opções de exportação num passo de histórico e o desfazer volta', () => {
    expect(state().workspace?.exportOptions.maxDepth).toBe(5)
    expect(state().setExportOptions({ maxDepth: 8, delegationMode: 'sessions' }).ok).toBe(true)
    expect(state().workspace?.exportOptions).toMatchObject({
      maxDepth: 8,
      delegationMode: 'sessions',
    })
    expect(state().canUndo).toBe(true)
    state().undo()
    expect(state().workspace?.exportOptions).toMatchObject({
      maxDepth: 5,
      delegationMode: 'central',
    })
    state().redo()
    expect(state().workspace?.exportOptions.maxDepth).toBe(8)
  })

  it('recusa opção fora da faixa sem mexer no histórico', () => {
    const result = state().setExportOptions({ maxDepth: 11 })
    expect(result.ok).toBe(false)
    expect(state().canUndo).toBe(false)
  })

  it('recusa ações sem workspace aberto', () => {
    state().close()
    expect(state().addAgent().ok).toBe(false)
    expect(state().connect('a', 'b').ok).toBe(false)
  })

  it('cria agentes e skills e liga', () => {
    const agent = state().addAgent({ name: 'Revisor' })
    const skill = state().addSkill({ name: 'Checklist' })
    if (!agent.ok || !skill.ok) throw new Error('criação')
    const link = state().connect(agent.value.id, skill.value.id)
    expect(link.ok).toBe(true)
    expect(state().workspace?.links).toHaveLength(1)
    expect(state().connect(agent.value.id, skill.value.id)).toMatchObject({
      ok: false,
      error: { message: 'Já ligados.' },
    })
  })

  it('desfaz e refaz criar e excluir, restaurando as ligações', () => {
    const agent = state().addAgent({ name: 'A' })
    const skill = state().addSkill({ name: 'S' })
    if (!agent.ok || !skill.ok) throw new Error('criação')
    state().connect(agent.value.id, skill.value.id)
    state().removeSkill(skill.value.id)
    expect(state().workspace?.skills).toHaveLength(0)
    expect(state().workspace?.links).toHaveLength(0)
    state().undo()
    expect(state().workspace?.skills).toHaveLength(1)
    expect(state().workspace?.links).toHaveLength(1)
    state().redo()
    expect(state().workspace?.skills).toHaveLength(0)
    expect(state().canRedo).toBe(false)
    expect(state().canUndo).toBe(true)
  })

  it('arrastar vários nós vale um passo só de desfazer', () => {
    const a = state().addAgent({ name: 'A' })
    const s = state().addSkill({ name: 'S' })
    if (!a.ok || !s.ok) throw new Error('criação')
    vi.advanceTimersByTime(5000)
    state().moveNodes([
      { id: a.value.id, position: { x: 10, y: 10 } },
      { id: s.value.id, position: { x: 20, y: 20 } },
    ])
    state().undo()
    expect(state().workspace?.agents[0]?.position).toEqual({ x: 0, y: 0 })
    expect(state().workspace?.skills[0]?.position).toEqual({ x: 0, y: 0 })
    expect(state().workspace?.agents).toHaveLength(1)
  })

  it('agrupa a digitação no mesmo campo por 1 segundo', () => {
    const agent = state().addAgent({ name: 'A' })
    if (!agent.ok) throw new Error('criação')
    vi.advanceTimersByTime(5000)
    state().updateAgent(agent.value.id, { description: 'o' })
    vi.advanceTimersByTime(300)
    state().updateAgent(agent.value.id, { description: 'oi' })
    vi.advanceTimersByTime(300)
    state().updateAgent(agent.value.id, { description: 'oi!' })
    state().undo()
    expect(state().workspace?.agents[0]?.description).toBe('')
  })

  it('edição inválida devolve o erro e não mexe no estado nem no histórico', () => {
    const agent = state().addAgent({ name: 'A' })
    if (!agent.ok) throw new Error('criação')
    const before = state().workspace
    const result = state().updateAgent(agent.value.id, { slug: 'Slug Ruim' })
    expect(result).toMatchObject({ ok: false, error: { code: 'slug-invalid' } })
    expect(state().workspace).toBe(before)
  })

  it('viewport não entra no histórico, mas é salvo no documento', () => {
    const agent = state().addAgent({ name: 'A' })
    if (!agent.ok) throw new Error('criação')
    const past = state().history?.past.length
    state().setViewport({ x: 5, y: 6, zoom: 2 })
    expect(state().history?.past.length).toBe(past)
    expect(state().workspace?.viewport).toEqual({ x: 5, y: 6, zoom: 2 })
    state().undo()
    expect(state().workspace?.viewport).toEqual({ x: 5, y: 6, zoom: 2 })
  })

  it('limpa da seleção o que deixou de existir', () => {
    const agent = state().addAgent({ name: 'A' })
    if (!agent.ok) throw new Error('criação')
    state().select({ nodeIds: [agent.value.id] })
    expect(state().selection.nodeIds).toEqual([agent.value.id])
    state().removeAgent(agent.value.id)
    expect(state().selection.nodeIds).toEqual([])
  })

  it('descreve a remoção para a confirmação', () => {
    const a = state().addAgent({ name: 'A' })
    const b = state().addAgent({ name: 'B' })
    const s = state().addSkill({ name: 'S' })
    if (!a.ok || !b.ok || !s.ok) throw new Error('criação')
    state().connect(a.value.id, s.value.id)
    state().connect(b.value.id, s.value.id)
    expect(state().describeRemoval('skill', s.value.id)?.message).toBe('Ligada a 2 agentes: A, B.')
  })

  it('abrir outro workspace zera histórico e seleção', () => {
    state().addAgent({ name: 'A' })
    openEmpty()
    expect(state().canUndo).toBe(false)
    expect(state().workspace?.agents).toHaveLength(0)
  })

  it('ignora commit sem mudança de conteúdo', () => {
    const agent = state().addAgent({ name: 'A' })
    if (!agent.ok) throw new Error('criação')
    const past = state().history?.past.length
    const revision = state().revision
    vi.advanceTimersByTime(5000)
    const current = state().workspace
    if (current === null) throw new Error('aberto')
    state().commitWorkspace({ ...current, updatedAt: '2030-01-01T00:00:00.000Z' })
    expect(state().history?.past.length).toBe(past)
    expect(state().revision).toBe(revision)
    expect(state().workspace).toBe(current)
  })

  it('desfaz pelo toast só se nada mudou depois', () => {
    const agent = state().addAgent({ name: 'A' })
    const skill = state().addSkill({ name: 'S' })
    if (!agent.ok || !skill.ok) throw new Error('criação')
    state().removeSkill(skill.value.id)
    const { revision } = state()
    state().moveNodes([{ id: agent.value.id, position: { x: 50, y: 50 } }])
    expect(state().undoIfRevision(revision)).toBe(false)
    expect(state().workspace?.skills).toHaveLength(0)
    expect(state().workspace?.agents[0]?.position).toEqual({ x: 50, y: 50 })
  })

  it('desfaz pelo toast quando nada mudou depois, mesmo com zoom e pan', () => {
    const skill = state().addSkill({ name: 'S' })
    if (!skill.ok) throw new Error('criação')
    state().removeSkill(skill.value.id)
    const { revision } = state()
    state().setViewport({ x: 9, y: 9, zoom: 1.5 })
    expect(state().undoIfRevision(revision)).toBe(true)
    expect(state().workspace?.skills).toHaveLength(1)
  })

  it('delega, recusa a repetição e a auto-delegação, e desfaz', () => {
    const a = state().addAgent({ name: 'A' })
    const b = state().addAgent({ name: 'B' })
    if (!a.ok || !b.ok) throw new Error('criação')
    expect(state().delegate(a.value.id, b.value.id).ok).toBe(true)
    expect(state().delegate(a.value.id, b.value.id)).toMatchObject({
      ok: false,
      error: { code: 'delegation-duplicated' },
    })
    expect(state().delegate(a.value.id, a.value.id)).toMatchObject({
      ok: false,
      error: { code: 'delegation-self' },
    })
    expect(state().workspace?.delegations).toHaveLength(1)
    state().undo()
    expect(state().workspace?.delegations).toHaveLength(0)
    state().redo()
    expect(state().workspace?.delegations).toHaveLength(1)
  })

  it('remove a delegação pelo id e pelo par', () => {
    const a = state().addAgent({ name: 'A' })
    const b = state().addAgent({ name: 'B' })
    if (!a.ok || !b.ok) throw new Error('criação')
    const created = state().delegate(a.value.id, b.value.id)
    if (!created.ok) throw new Error('delegação')
    expect(state().undelegate(created.value.id).ok).toBe(true)
    state().delegate(a.value.id, b.value.id)
    expect(state().undelegatePair(a.value.id, b.value.id).ok).toBe(true)
    expect(state().workspace?.delegations).toHaveLength(0)
  })

  it('a seleção de aresta inclui delegações e some quando ela é removida', () => {
    const a = state().addAgent({ name: 'A' })
    const b = state().addAgent({ name: 'B' })
    if (!a.ok || !b.ok) throw new Error('criação')
    const created = state().delegate(a.value.id, b.value.id)
    if (!created.ok) throw new Error('delegação')
    state().select({ linkIds: [created.value.id] })
    expect(state().selection.linkIds).toEqual([created.value.id])
    state().undelegate(created.value.id)
    expect(state().selection.linkIds).toEqual([])
  })

  it('criar já ligado vira um passo só no histórico', () => {
    const a = state().addAgent({ name: 'A' })
    if (!a.ok) throw new Error('criação')
    const past = state().history?.past.length ?? 0
    expect(state().addSubAgent(a.value.id).ok).toBe(true)
    expect(state().addDelegator(a.value.id).ok).toBe(true)
    expect(state().addLinkedSkill(a.value.id).ok).toBe(true)
    expect(state().history?.past.length).toBe(past + 3)
    state().undo()
    expect(state().workspace?.skills).toHaveLength(0)
    expect(state().workspace?.links).toHaveLength(0)
    expect(state().workspace?.agents).toHaveLength(3)
  })

  it('recusa criar já ligado sem workspace aberto', () => {
    state().close()
    expect(state().addSubAgent('x').ok).toBe(false)
    expect(state().delegate('a', 'b').ok).toBe(false)
  })
})
