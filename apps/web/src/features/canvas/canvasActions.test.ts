import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createTestContext } from '@agentis/core/testing'
import { createWorkspace } from '@agentis/core'
import { useWorkspaceStore } from '@/features/workspace'
import { useConfirmStore } from '@/shared/ui/confirmStore'
import { useToastStore } from '@/shared/ui/toastStore'
import {
  connectNodes,
  createConnected,
  deleteItems,
  toggleDelegation,
  undoWhenUnchanged,
} from './canvasActions'
import { LEAVE_MS, useCanvasUi } from './canvasUiStore'

const state = () => useWorkspaceStore.getState()

function seed(): { agentId: string; skillId: string } {
  const created = createWorkspace('Time', createTestContext())
  if (!created.ok) throw new Error('workspace')
  state().open(created.value)
  const agent = state().addAgent({ name: 'A' })
  const skill = state().addSkill({ name: 'S' })
  if (!agent.ok || !skill.ok) throw new Error('criação')
  return { agentId: agent.value.id, skillId: skill.value.id }
}

function seedTeam(): { a: string; b: string; c: string } {
  const created = createWorkspace('Time', createTestContext())
  if (!created.ok) throw new Error('workspace')
  state().open(created.value)
  const a = state().addAgent({ name: 'A' })
  const b = state().addAgent({ name: 'B' })
  const c = state().addAgent({ name: 'C' })
  if (!a.ok || !b.ok || !c.ok) throw new Error('criação')
  return { a: a.value.id, b: b.value.id, c: c.value.id }
}

const toastMessages = () => useToastStore.getState().toasts.map((item) => item.message)

describe('canvasActions', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-11-30T12:00:00Z'))
    useToastStore.setState({ toasts: [], announcement: '' })
    useCanvasUi.getState().clearLeaving()
    return () => {
      vi.useRealTimers()
    }
  })

  it('exclui sem confirmar quando o item não tem ligação e some do canvas depois da saída', async () => {
    const { skillId } = seed()
    const running = deleteItems([skillId], [])
    expect(useCanvasUi.getState().leavingNodeIds.has(skillId)).toBe(true)
    await vi.advanceTimersByTimeAsync(LEAVE_MS + 10)
    await running
    expect(state().workspace?.skills).toHaveLength(0)
    expect(useCanvasUi.getState().leavingNodeIds.size).toBe(0)
  })

  it('duas exclusões seguidas viram um passo só e um toast só', async () => {
    const { skillId } = seed()
    const past = state().history?.past.length ?? 0
    const first = deleteItems([skillId], [])
    const second = deleteItems([skillId], [])
    await vi.advanceTimersByTimeAsync(LEAVE_MS + 10)
    await Promise.all([first, second])
    expect(state().history?.past.length).toBe(past + 1)
    expect(useToastStore.getState().toasts).toHaveLength(1)
  })

  it('não empilha passo quando os itens já sumiram durante a saída', async () => {
    const { skillId } = seed()
    const running = deleteItems([skillId], [])
    state().removeSkill(skillId)
    const past = state().history?.past.length ?? 0
    await vi.advanceTimersByTimeAsync(LEAVE_MS + 10)
    await running
    expect(state().history?.past.length).toBe(past)
    expect(useToastStore.getState().toasts).toHaveLength(0)
  })

  it('o Desfazer do toast restaura a exclusão se nada mudou depois', async () => {
    const { skillId } = seed()
    const running = deleteItems([skillId], [])
    await vi.advanceTimersByTimeAsync(LEAVE_MS + 10)
    await running
    const action = useToastStore.getState().toasts[0]?.action
    action?.run()
    expect(state().workspace?.skills).toHaveLength(1)
  })

  it('o Desfazer do toast não desfaz outra alteração feita depois da exclusão', async () => {
    const { agentId, skillId } = seed()
    const running = deleteItems([skillId], [])
    await vi.advanceTimersByTimeAsync(LEAVE_MS + 10)
    await running
    const action = useToastStore.getState().toasts[0]?.action
    state().moveNodes([{ id: agentId, position: { x: 80, y: 80 } }])
    action?.run()
    expect(state().workspace?.skills).toHaveLength(0)
    expect(state().workspace?.agents[0]?.position).toEqual({ x: 80, y: 80 })
    expect(useToastStore.getState().toasts.at(-1)?.message).toBe(
      'Já houve outras alterações; use ⌘Z.',
    )
  })

  it('undoWhenUnchanged avisa quando a revisão mudou', () => {
    seed()
    undoWhenUnchanged(-1)
    expect(useToastStore.getState().toasts).toHaveLength(1)
  })

  it('liga agente a agente como delegação, com a aresta marcada como nova', () => {
    const { a, b } = seedTeam()
    expect(connectNodes(a, b)).toBe(true)
    const [delegation] = state().workspace?.delegations ?? []
    expect(delegation).toMatchObject({ fromAgentId: a, toAgentId: b })
    expect(useCanvasUi.getState().freshLinkIds.has(delegation?.id ?? '')).toBe(true)
  })

  it('recusa a auto-ligação sem criar nada', () => {
    const { a } = seedTeam()
    expect(connectNodes(a, a)).toBe(false)
    expect(state().workspace?.delegations).toHaveLength(0)
  })

  it('avisa Já delega na repetição, sem criar outra delegação', () => {
    const { a, b } = seedTeam()
    connectNodes(a, b)
    expect(connectNodes(a, b)).toBe(false)
    expect(state().workspace?.delegations).toHaveLength(1)
    expect(toastMessages()).toContain('Já delega')
  })

  it('avisa quando a delegação fecha um ciclo e mesmo assim cria', () => {
    const { a, b } = seedTeam()
    connectNodes(a, b)
    expect(connectNodes(b, a)).toBe(true)
    expect(state().workspace?.delegations).toHaveLength(2)
    expect(toastMessages()).toContain('Ciclo de delegação criado. Veja em Problemas.')
  })

  it('remove a delegação selecionada e o Desfazer a restaura', async () => {
    const { a, b } = seedTeam()
    connectNodes(a, b)
    const id = state().workspace?.delegations[0]?.id ?? ''
    const running = deleteItems([], [id])
    await vi.advanceTimersByTimeAsync(LEAVE_MS + 10)
    await running
    expect(state().workspace?.delegations).toHaveLength(0)
    expect(toastMessages().at(-1)).toBe('Delegação removida')
    useToastStore.getState().toasts.at(-1)?.action?.run()
    expect(state().workspace?.delegations).toHaveLength(1)
  })

  it('excluir um agente leva as delegações dele e desfazer restaura tudo', async () => {
    const { a, b, c } = seedTeam()
    connectNodes(a, b)
    connectNodes(b, c)
    const running = deleteItems([b], [])
    const asked = useConfirmStore.getState().request
    expect(asked?.message).toBe('Delega para 1 agente: C. Acionado por 1 agente: A.')
    useConfirmStore.getState().settle('confirm')
    await vi.advanceTimersByTimeAsync(LEAVE_MS + 10)
    await running
    expect(state().workspace?.delegations).toHaveLength(0)
    state().undo()
    expect(state().workspace?.agents).toHaveLength(3)
    expect(state().workspace?.delegations).toHaveLength(2)
  })

  it('toggleDelegation cria e depois remove', async () => {
    const { a, b } = seedTeam()
    toggleDelegation(a, b)
    expect(state().workspace?.delegations).toHaveLength(1)
    const running = Promise.resolve(toggleDelegation(a, b))
    await vi.advanceTimersByTimeAsync(LEAVE_MS + 10)
    await running
    expect(state().workspace?.delegations).toHaveLength(0)
  })

  it('createConnected cria o sub-agente e a delegação num passo só de desfazer', () => {
    const { a } = seedTeam()
    const past = state().history?.past.length ?? 0
    const id = createConnected('subagent', a, { x: 900, y: 300 })
    expect(id).not.toBeNull()
    expect(state().history?.past.length).toBe(past + 1)
    expect(state().workspace?.agents).toHaveLength(4)
    expect(state().workspace?.delegations).toEqual([
      expect.objectContaining({ fromAgentId: a, toAgentId: id }),
    ])
    expect(state().selection.nodeIds).toEqual([id])
    expect(useCanvasUi.getState().freshNodeIds.has(id ?? '')).toBe(true)
    state().undo()
    expect(state().workspace?.agents).toHaveLength(3)
    expect(state().workspace?.delegations).toHaveLength(0)
  })

  it('createConnected cria skill, orquestrador e agente já ligados', () => {
    const { a } = seedTeam()
    createConnected('skill', a, { x: 900, y: 300 })
    expect(state().workspace?.links).toHaveLength(1)
    createConnected('orchestrator', a, { x: 100, y: 100 })
    expect(state().workspace?.delegations[0]?.toAgentId).toBe(a)
    const skill = state().workspace?.skills[0]?.id ?? ''
    createConnected('agent', skill, { x: 100, y: 500 })
    expect(state().workspace?.links).toHaveLength(2)
  })

  it('createConnected sem ponto de soltura usa a posição ao lado da origem', () => {
    const { a } = seedTeam()
    const id = createConnected('subagent', a)
    const created = state().workspace?.agents.find((agent) => agent.id === id)
    const origin = state().workspace?.agents.find((agent) => agent.id === a)
    expect(created?.position.x).toBeGreaterThan((origin?.position.x ?? 0) + 248)
  })
})
