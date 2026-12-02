import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react'
import { MotionConfig } from 'motion/react'
import type { ReactNode } from 'react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createWorkspace, type Workspace } from '@agentis/core'
import { createTestContext } from '@agentis/core/testing'
import type { CanvasCommands } from '@/features/canvas'
import { LinkedCopyBar } from '@/features/community'
import { useWorkspaceStore } from '@/features/workspace'
import type * as CommunityOriginal from '@/shared/api/communityApi'
import type { WorkflowDetail, WorkflowSummary } from '@/shared/api/contract'
import type * as Original from '@/shared/api/workflowsApi'
import { useConfirmStore } from '@/shared/ui/confirmStore'
import { useEditorSession } from './useEditorSession'
import { useHotkeys } from './useHotkeys'

const api = vi.hoisted(() => ({
  get: vi.fn(),
  head: vi.fn(),
  save: vi.fn(),
  list: vi.fn(),
}))

const community = vi.hoisted(() => ({
  detach: vi.fn(),
}))

vi.mock('@/shared/api/workflowsApi', async (importOriginal) => ({
  ...(await importOriginal<typeof Original>()),
  workflowsApi: api,
}))

vi.mock('@/shared/api/communityApi', async (importOriginal) => ({
  ...(await importOriginal<typeof CommunityOriginal>()),
  communityApi: community,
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
  const created = createWorkspace('Time copiado', createTestContext())
  if (!created.ok) throw new Error('workspace')
  return created.value
}

function detail(ws: Workspace, revision: number): WorkflowDetail {
  return { id: ws.id, revision, updatedAt: '2026-12-02T12:00:00.000Z', document: ws }
}

function summary(id: string, ref: WorkflowSummary['community']): WorkflowSummary {
  return {
    id,
    name: 'Time copiado',
    description: '',
    agentCount: 1,
    skillCount: 0,
    linkCount: 0,
    delegationCount: 0,
    revision: 1,
    createdAt: '2026-12-02T12:00:00.000Z',
    updatedAt: '2026-12-02T12:00:00.000Z',
    lastEditSource: 'import',
    thumbnail: null,
    projectId: null,
    community: ref,
  }
}

function newClient(): QueryClient {
  return new QueryClient({ defaultOptions: { queries: { retry: false } } })
}

function wrapperFor(client: QueryClient) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={client}>
        <MemoryRouter>{children}</MemoryRouter>
      </QueryClientProvider>
    )
  }
}

async function openCopy(ws: Workspace, following = true) {
  api.get.mockResolvedValueOnce(detail(ws, 1))
  api.list.mockResolvedValue({
    items: [summary(ws.id, { kind: 'copy', listingId: 'l1', following })],
    total: 1,
    limit: 100,
    offset: 0,
  })
  const hook = renderHook(() => useEditorSession(ws.id), { wrapper: wrapperFor(newClient()) })
  await waitFor(() => {
    expect(hook.result.current.phase).toBe('ready')
  })
  await waitFor(() => {
    expect(FakeEventSource.instances.length).toBeGreaterThan(0)
  })
  return hook
}

describe('editor de uma cópia vinculada da comunidade', () => {
  beforeEach(() => {
    FakeEventSource.instances = []
    Object.values(api).forEach((mock) => mock.mockReset())
    community.detach.mockReset()
    vi.stubGlobal('EventSource', FakeEventSource)
    state().close()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    state().close()
  })

  it('abre só para leitura: edições são recusadas e nada é gravado', async () => {
    const ws = workspace()
    const { result } = await openCopy(ws)
    expect(result.current.readOnly).toBe(true)
    expect(state().readOnly).toBe(true)

    let added: { ok: boolean } | null = null
    act(() => {
      added = state().addAgent()
      state().updateWorkspace({ name: 'Mudei' })
      state().moveNodes([])
      state().undo()
    })
    expect(added).toMatchObject({ ok: false })
    expect(state().workspace?.name).toBe('Time copiado')
    expect(state().workspace?.agents).toHaveLength(0)
    expect(state().canUndo).toBe(false)

    await act(async () => {
      await result.current.flush()
    })
    expect(api.save).not.toHaveBeenCalled()
    expect(result.current.saveSnapshot.status).toBe('idle')
  })

  it('ainda recebe a atualização vinda do autor', async () => {
    const ws = workspace()
    await openCopy(ws)
    api.get.mockResolvedValueOnce(detail({ ...ws, name: 'Versão nova do autor' }, 2))
    const source = FakeEventSource.instances.at(-1)
    act(() => {
      source?.emit('updated', { revision: 2, source: 'community' })
    })
    await waitFor(() => {
      expect(state().workspace?.name).toBe('Versão nova do autor')
    })
    expect(state().readOnly).toBe(true)
    expect(api.save).not.toHaveBeenCalled()
  })

  it('workflow comum continua editável', async () => {
    const ws = workspace()
    api.get.mockResolvedValueOnce(detail(ws, 1))
    api.list.mockResolvedValue({ items: [summary(ws.id, null)], total: 1, limit: 100, offset: 0 })
    const { result } = renderHook(() => useEditorSession(ws.id), {
      wrapper: wrapperFor(newClient()),
    })
    await waitFor(() => {
      expect(result.current.phase).toBe('ready')
    })
    expect(result.current.readOnly).toBe(false)
    act(() => {
      state().updateWorkspace({ name: 'Editado' })
    })
    expect(state().workspace?.name).toBe('Editado')
  })
})

describe('atalhos no modo só leitura', () => {
  function commands(): CanvasCommands {
    const proxy = new Proxy<Record<string, unknown>>(
      {},
      {
        get: (target, key: string) => {
          target[key] ??= vi.fn()
          return target[key]
        },
      },
    )
    return proxy as unknown as CanvasCommands
  }

  it('desliga apagar, criar e desfazer, mas mantém ajustar à tela', () => {
    const cmds = commands()
    const undo = vi.spyOn(state(), 'undo')
    renderHook(() => {
      useHotkeys({ commands: cmds, flush: () => Promise.resolve(), back: vi.fn(), readOnly: true })
    })
    fireEvent.keyDown(window, { key: 'Delete' })
    fireEvent.keyDown(window, { key: 'a' })
    fireEvent.keyDown(window, { key: 'l' })
    fireEvent.keyDown(window, { key: 'z', metaKey: true })
    fireEvent.keyDown(window, { key: 'd', metaKey: true })
    fireEvent.keyDown(window, { key: 'f' })
    expect(cmds.deleteSelection).not.toHaveBeenCalled()
    expect(cmds.addNode).not.toHaveBeenCalled()
    expect(cmds.organize).not.toHaveBeenCalled()
    expect(cmds.duplicateSelection).not.toHaveBeenCalled()
    expect(undo).not.toHaveBeenCalled()
    expect(cmds.fit).toHaveBeenCalledTimes(1)
    undo.mockRestore()
  })
})

describe('faixa da cópia vinculada', () => {
  beforeEach(() => {
    community.detach.mockReset()
    useConfirmStore.setState({ request: null })
  })

  function renderBar(following: boolean) {
    const onDetached = vi.fn()
    render(
      <QueryClientProvider client={newClient()}>
        <MotionConfig reducedMotion="always">
          <LinkedCopyBar workflowId="w1" following={following} onDetached={onDetached} />
        </MotionConfig>
      </QueryClientProvider>,
    )
    return { onDetached }
  }

  it('mostra o estado do vínculo', () => {
    renderBar(false)
    expect(screen.getByText('Cópia da comunidade: o autor parou de compartilhar')).toBeTruthy()
  })

  it('desvincula só depois de confirmar', async () => {
    community.detach.mockResolvedValueOnce(summary('w1', null))
    const { onDetached } = renderBar(true)
    expect(screen.getByText('Cópia da comunidade: recebe as atualizações do autor')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Desvincular para editar' }))
    await waitFor(() => {
      expect(useConfirmStore.getState().request?.title).toBe('Desvincular esta cópia?')
    })
    expect(community.detach).not.toHaveBeenCalled()
    act(() => {
      useConfirmStore.getState().settle('confirm')
    })
    await waitFor(() => {
      expect(onDetached).toHaveBeenCalledTimes(1)
    })
    expect(community.detach).toHaveBeenCalledWith('w1')
  })

  it('cancelar a confirmação não desvincula', async () => {
    const { onDetached } = renderBar(true)
    fireEvent.click(screen.getByRole('button', { name: 'Desvincular para editar' }))
    await waitFor(() => {
      expect(useConfirmStore.getState().request).not.toBeNull()
    })
    act(() => {
      useConfirmStore.getState().settle('cancel')
    })
    await Promise.resolve()
    expect(community.detach).not.toHaveBeenCalled()
    expect(onDetached).not.toHaveBeenCalled()
  })
})
