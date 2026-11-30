import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createWorkspace, type Workspace } from '@agentis/core'
import { createTestContext } from '@agentis/core/testing'
import { useWorkspaceStore } from '@/features/workspace'
import { applyRemoteWorkspace } from './applyRemote'

const state = () => useWorkspaceStore.getState()

function base(): Workspace {
  const created = createWorkspace('Time', createTestContext())
  if (!created.ok) throw new Error('workspace')
  return created.value
}

describe('applyRemoteWorkspace', () => {
  beforeEach(() => {
    state().close()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('troca o workspace pelo remoto quando nada mudou localmente', async () => {
    const local = base()
    state().open(local)
    const revision = state().revision
    const outcome = await applyRemoteWorkspace({ ...local, name: 'Da IA' }, revision)
    expect(outcome.status).toBe('applied')
    expect(state().workspace?.name).toBe('Da IA')
  })

  it('não sobrescreve uma edição local feita depois que a busca começou', async () => {
    const local = base()
    state().open(local)
    const revision = state().revision
    state().updateWorkspace({ name: 'Edição local' })
    const outcome = await applyRemoteWorkspace({ ...local, name: 'Da IA' }, revision)
    expect(outcome.status).toBe('stale')
    expect(state().workspace?.name).toBe('Edição local')
  })

  it('não sobrescreve uma edição feita durante a animação de remoção', async () => {
    vi.useFakeTimers()
    const local = base()
    const withAgent = state()
    withAgent.open(local)
    const added = state().addAgent({ name: 'Sai' })
    if (!added.ok) throw new Error('agente')
    const current = state().workspace
    if (current === null) throw new Error('aberto')
    const revision = state().revision
    const pending = applyRemoteWorkspace({ ...local, name: 'Da IA' }, revision)
    state().updateWorkspace({ name: 'Edição durante a animação' })
    await vi.advanceTimersByTimeAsync(1000)
    const outcome = await pending
    expect(outcome.status).toBe('stale')
    expect(state().workspace?.name).toBe('Edição durante a animação')
  })
})
