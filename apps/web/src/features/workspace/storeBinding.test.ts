import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createWorkspace } from '@agentis/core'
import { createTestContext } from '@agentis/core/testing'
import { bindStoreToAutosave } from './storeBinding'
import { markRemoteWorkspace } from './workflowSync'
import { useWorkspaceStore } from './workspaceStore'

const state = () => useWorkspaceStore.getState()

function open(): string {
  const created = createWorkspace('Time', createTestContext())
  if (!created.ok) throw new Error('workspace')
  state().close()
  state().open(created.value)
  return created.value.id
}

describe('ligação do store ao autosave', () => {
  let workflowId = ''
  beforeEach(() => {
    workflowId = open()
  })

  it('pan e zoom (só o viewport) não agendam gravação', () => {
    const schedule = vi.fn()
    const unbind = bindStoreToAutosave(workflowId, schedule)
    state().setViewport({ x: 10, y: 20, zoom: 1.2 })
    expect(schedule).not.toHaveBeenCalled()
    unbind()
  })

  it('mover um nó agenda gravação, e o viewport mais novo vai junto', () => {
    const agent = state().addAgent({ name: 'A' })
    if (!agent.ok) throw new Error('agente')
    const schedule = vi.fn()
    const unbind = bindStoreToAutosave(workflowId, schedule)
    state().setViewport({ x: 5, y: 5, zoom: 0.9 })
    state().moveNodes([{ id: agent.value.id, position: { x: 240, y: 120 } }])
    expect(schedule).toHaveBeenCalledTimes(1)
    expect(schedule.mock.calls[0]?.[0]).toMatchObject({ viewport: { x: 5, y: 5, zoom: 0.9 } })
    unbind()
  })

  it('renomear o workflow agenda gravação', () => {
    const schedule = vi.fn()
    const unbind = bindStoreToAutosave(workflowId, schedule)
    state().updateWorkspace({ name: 'Outro nome' })
    expect(schedule).toHaveBeenCalledTimes(1)
    unbind()
  })

  it('ignora workspace vindo do servidor e workflow de outro id', () => {
    const schedule = vi.fn()
    const unbind = bindStoreToAutosave(workflowId, schedule)
    const current = state().workspace
    if (current === null) throw new Error('aberto')
    state().commitWorkspace(markRemoteWorkspace({ ...current, name: 'Remoto' }))
    expect(schedule).not.toHaveBeenCalled()
    unbind()
    const other = vi.fn()
    const unbindOther = bindStoreToAutosave('outro-id', other)
    state().updateWorkspace({ name: 'Local' })
    expect(other).not.toHaveBeenCalled()
    unbindOther()
  })
})
