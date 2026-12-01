import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '@/shared/api/http'
import type { WorkflowSummary } from '@/shared/api/contract'
import { WORKFLOW_LIST_KEY } from '@/shared/api/workflowCache'
import type * as Original from '@/shared/api/workflowsApi'
import { useToastStore } from '@/shared/ui/toastStore'
import { useWorkflowActions } from './useWorkflows'

const api = vi.hoisted(() => ({
  patch: vi.fn(),
  remove: vi.fn(),
  restore: vi.fn(),
  duplicate: vi.fn(),
  create: vi.fn(),
  importAgentFile: vi.fn(),
  list: vi.fn(),
}))

vi.mock('@/shared/api/workflowsApi', async (importOriginal) => ({
  ...(await importOriginal<typeof Original>()),
  workflowsApi: api,
}))

function summary(id: string, name: string): WorkflowSummary {
  return {
    id,
    name,
    description: '',
    agentCount: 1,
    skillCount: 0,
    linkCount: 0,
    delegationCount: 0,
    revision: 1,
    createdAt: '2026-11-30T12:00:00.000Z',
    updatedAt: '2026-11-30T12:00:00.000Z',
    lastEditSource: 'web',
    thumbnail: null,
    projectId: null,
  }
}

function setup() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  client.setQueryData(WORKFLOW_LIST_KEY, [summary('a', 'Alfa'), summary('b', 'Beta')])
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  )
  const hook = renderHook(() => useWorkflowActions(), { wrapper })
  const names = () => client.getQueryData<WorkflowSummary[]>(WORKFLOW_LIST_KEY)?.map((i) => i.name)
  return { client, hook, names }
}

describe('useWorkflowActions', () => {
  beforeEach(() => {
    Object.values(api).forEach((mock) => mock.mockReset())
    useToastStore.setState({ toasts: [], announcement: '' })
  })

  it('renomear mostra o nome novo na hora e desfaz se o servidor recusar', async () => {
    api.patch.mockRejectedValueOnce(
      new ApiError({ status: 500, code: 'internal', message: 'Falhou' }),
    )
    const { hook, names } = setup()
    act(() => {
      hook.result.current.rename.mutate({ id: 'a', name: 'Novo nome' })
    })
    await waitFor(() => {
      expect(names()).toContain('Novo nome')
    })
    await waitFor(() => {
      expect(names()).toEqual(['Alfa', 'Beta'])
    })
    expect(useToastStore.getState().toasts.at(-1)).toMatchObject({ kind: 'error' })
  })

  it('renomear com sucesso troca pelo resumo do servidor', async () => {
    api.patch.mockResolvedValueOnce({ ...summary('a', 'Alfa 2'), revision: 2 })
    const { hook, names } = setup()
    await act(async () => {
      await hook.result.current.rename.mutateAsync({ id: 'a', name: 'Alfa 2' })
    })
    expect(names()).toEqual(['Alfa 2', 'Beta'])
  })

  it('excluir tira o card, avisa com Desfazer e Desfazer restaura', async () => {
    api.remove.mockResolvedValueOnce(undefined)
    api.restore.mockResolvedValueOnce(summary('a', 'Alfa'))
    const { hook, names } = setup()
    await act(async () => {
      await hook.result.current.remove.mutateAsync('a')
    })
    expect(names()).toEqual(['Beta'])
    const toast = useToastStore.getState().toasts.at(-1)
    expect(toast?.message).toBe('Workflow excluído')
    expect(toast?.action?.label).toBe('Desfazer')
    act(() => {
      toast?.action?.run()
    })
    await waitFor(() => {
      expect(api.restore).toHaveBeenCalledWith('a')
    })
    await waitFor(() => {
      expect(names()).toContain('Alfa')
    })
  })

  it('excluir que falha devolve o card e mostra o erro', async () => {
    api.remove.mockRejectedValueOnce(
      new ApiError({ status: 500, code: 'internal', message: 'Falhou' }),
    )
    const { hook, names } = setup()
    await act(async () => {
      await hook.result.current.remove.mutateAsync('a').catch(() => undefined)
    })
    expect(names()).toEqual(['Alfa', 'Beta'])
    expect(useToastStore.getState().toasts.at(-1)).toMatchObject({ kind: 'error' })
  })

  it('duplicar e importar põem o novo item no topo da lista', async () => {
    api.duplicate.mockResolvedValueOnce(summary('c', 'Alfa (cópia)'))
    api.importAgentFile.mockResolvedValueOnce({ summary: summary('d', 'Importado') })
    const { hook, names } = setup()
    await act(async () => {
      await hook.result.current.duplicate.mutateAsync({ id: 'a' })
      await hook.result.current.importFile.mutateAsync({ text: '{}', projectId: 'p1' })
    })
    expect(names()).toEqual(['Importado', 'Alfa (cópia)', 'Alfa', 'Beta'])
    expect(api.importAgentFile).toHaveBeenCalledWith('{}', 'p1')
  })

  it('criar dentro de um projeto manda o projectId', async () => {
    api.create.mockResolvedValueOnce({ id: 'n', revision: 1, updatedAt: '', document: {} })
    api.list.mockResolvedValue({ items: [], total: 0, limit: 100, offset: 0 })
    const { hook } = setup()
    await act(async () => {
      await hook.result.current.create.mutateAsync({ name: 'Novo', projectId: 'p1' })
    })
    expect(api.create).toHaveBeenCalledWith({ name: 'Novo', projectId: 'p1' })
  })
})
