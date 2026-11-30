import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createWorkspace, type Workspace } from '@agentis/core'
import { createTestContext } from '@agentis/core/testing'
import { useWorkspaceStore } from '@/features/workspace'
import type { WorkflowDetail } from '@/shared/api/contract'
import type * as Original from '@/shared/api/workflowsApi'
import { RevisionConflictError } from '@/shared/api/workflowsApi'
import { useEditorSession } from './useEditorSession'

const api = vi.hoisted(() => ({
  get: vi.fn(),
  head: vi.fn(),
  save: vi.fn(),
}))

vi.mock('@/shared/api/workflowsApi', async (importOriginal) => ({
  ...(await importOriginal<typeof Original>()),
  workflowsApi: api,
}))

class FakeEventSource {
  static instances: FakeEventSource[] = []
  onopen: (() => void) | null = null
  onerror: (() => void) | null = null
  private readonly listeners = new Map<string, (event: { data: string }) => void>()

  constructor() {
    FakeEventSource.instances.push(this)
  }

  addEventListener(type: string, listener: (event: { data: string }) => void): void {
    this.listeners.set(type, listener)
  }

  close(): void {
    this.listeners.clear()
  }

  emit(type: string, data: unknown): void {
    this.listeners.get(type)?.({ data: JSON.stringify(data) })
  }
}

const state = () => useWorkspaceStore.getState()

function workspace(): Workspace {
  const created = createWorkspace('Fluxo', createTestContext())
  if (!created.ok) throw new Error('workspace')
  return created.value
}

function detail(ws: Workspace, revision: number): WorkflowDetail {
  return { id: ws.id, revision, updatedAt: '2026-11-30T12:00:00.000Z', document: ws }
}

function wrapper({ children }: { children: ReactNode }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>
}

async function openSession(ws: Workspace) {
  api.get.mockResolvedValueOnce(detail(ws, 1))
  const hook = renderHook(() => useEditorSession(ws.id), { wrapper })
  await waitFor(() => {
    expect(hook.result.current.phase).toBe('ready')
  })
  await waitFor(() => {
    expect(FakeEventSource.instances.length).toBeGreaterThan(0)
  })
  return hook
}

describe('useEditorSession', () => {
  beforeEach(() => {
    FakeEventSource.instances = []
    api.get.mockReset()
    api.head.mockReset()
    api.save.mockReset()
    vi.stubGlobal('EventSource', FakeEventSource)
    state().close()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('um 409 ao gravar vira conflito de gravação', async () => {
    const ws = workspace()
    const { result } = await openSession(ws)
    api.save.mockRejectedValueOnce(new RevisionConflictError(null))
    act(() => {
      state().updateWorkspace({ name: 'Editado' })
    })
    await act(async () => {
      await result.current.flush()
    })
    expect(result.current.conflict).toMatchObject({ reason: 'save' })
  })

  it('pan e zoom não gravam nada no servidor', async () => {
    const ws = workspace()
    const { result } = await openSession(ws)
    act(() => {
      state().setViewport({ x: 40, y: 30, zoom: 0.7 })
    })
    await act(async () => {
      await result.current.flush()
    })
    expect(api.save).not.toHaveBeenCalled()
    expect(result.current.saveSnapshot.status).toBe('idle')
  })

  it('mover um nó grava e devolve o resumo ao cache do painel', async () => {
    const ws = workspace()
    const { result } = await openSession(ws)
    api.save.mockResolvedValueOnce({ revision: 2, updatedAt: 'x' })
    act(() => {
      state().updateWorkspace({ name: 'Novo nome' })
    })
    await act(async () => {
      await result.current.flush()
    })
    expect(api.save).toHaveBeenCalledTimes(1)
    expect(result.current.saveSnapshot.status).toBe('saved')
  })

  it('edição local durante a busca da mudança remota vira conflito e não é sobrescrita', async () => {
    const ws = workspace()
    const { result } = await openSession(ws)
    let release: (value: WorkflowDetail) => void = () => undefined
    api.get.mockReturnValueOnce(
      new Promise<WorkflowDetail>((resolve) => {
        release = resolve
      }),
    )
    const source = FakeEventSource.instances.at(-1)
    act(() => {
      source?.emit('updated', { revision: 2, source: 'mcp', clientId: 'outro' })
    })
    act(() => {
      state().updateWorkspace({ name: 'Minha edição' })
    })
    await act(async () => {
      release(detail({ ...ws, name: 'Da IA' }, 2))
      await Promise.resolve()
    })
    await waitFor(() => {
      expect(result.current.conflict).toMatchObject({ reason: 'remote', source: 'mcp' })
    })
    expect(state().workspace?.name).toBe('Minha edição')
  })

  it('workflow excluído em outro lugar para o autosave e mostra "não encontrado"', async () => {
    const ws = workspace()
    const { result } = await openSession(ws)
    const source = FakeEventSource.instances.at(-1)
    act(() => {
      source?.emit('deleted', {})
    })
    await waitFor(() => {
      expect(result.current.phase).toBe('missing')
    })
    act(() => {
      state().updateWorkspace({ name: 'Depois de excluído' })
    })
    await act(async () => {
      await result.current.flush()
    })
    expect(api.save).not.toHaveBeenCalled()
  })
})
