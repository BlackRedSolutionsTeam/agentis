import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ProjectList, ProjectSummary, WorkflowSummary } from '@/shared/api/contract'
import { ApiError } from '@/shared/api/http'
import type * as OriginalProjects from '@/shared/api/projectsApi'
import { queryKeys } from '@/shared/api/queryKeys'
import { WORKFLOW_LIST_KEY } from '@/shared/api/workflowCache'
import type * as OriginalWorkflows from '@/shared/api/workflowsApi'
import { useToastStore } from '@/shared/ui/toastStore'
import { reorderProjects } from './projectParams'
import { useProjectActions } from './useProjects'

const projectsApi = vi.hoisted(() => ({
  list: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  remove: vi.fn(),
  restore: vi.fn(),
}))

const workflowsApi = vi.hoisted(() => ({ move: vi.fn(), list: vi.fn() }))

vi.mock('@/shared/api/projectsApi', async (importOriginal) => ({
  ...(await importOriginal<typeof OriginalProjects>()),
  projectsApi,
}))

vi.mock('@/shared/api/workflowsApi', async (importOriginal) => ({
  ...(await importOriginal<typeof OriginalWorkflows>()),
  workflowsApi,
}))

const A = 'aaaaaaaa-0000-7000-8000-000000000001'
const B = 'bbbbbbbb-0000-7000-8000-000000000002'
const C = 'cccccccc-0000-7000-8000-000000000003'

function project(id: string, name: string, position: number, workflowCount: number) {
  return {
    id,
    name,
    color: 'cyan',
    position,
    workflowCount,
    createdAt: '2026-12-01T12:00:00.000Z',
    updatedAt: '2026-12-01T12:00:00.000Z',
  } satisfies ProjectSummary
}

function workflow(id: string, projectId: string | null): WorkflowSummary {
  return {
    id,
    name: id,
    description: '',
    agentCount: 0,
    skillCount: 0,
    linkCount: 0,
    delegationCount: 0,
    revision: 4,
    createdAt: '2026-12-01T12:00:00.000Z',
    updatedAt: '2026-12-01T12:00:00.000Z',
    lastEditSource: 'web',
    thumbnail: null,
    projectId,
    community: null,
  }
}

const PROJECTS: ProjectList = {
  items: [project(A, 'Acme', 1, 1), project(B, 'Beta', 2, 0), project(C, 'Gama', 3, 0)],
  unassignedCount: 1,
}

function setup() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  client.setQueryData(queryKeys.projects, PROJECTS)
  client.setQueryData(WORKFLOW_LIST_KEY, [workflow('w1', A), workflow('w2', null)])
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  )
  const hook = renderHook(() => useProjectActions(), { wrapper })
  const workflows = () =>
    client.getQueryData<WorkflowSummary[]>(WORKFLOW_LIST_KEY)?.map((item) => item.projectId)
  const projects = () => client.getQueryData<ProjectList>(queryKeys.projects)
  return { client, hook, workflows, projects }
}

function failure() {
  return new ApiError({ status: 500, code: 'internal', message: 'Falhou' })
}

describe('useProjectActions', () => {
  beforeEach(() => {
    Object.values(projectsApi).forEach((mock) => mock.mockReset())
    Object.values(workflowsApi).forEach((mock) => mock.mockReset())
    projectsApi.list.mockResolvedValue(PROJECTS)
    useToastStore.setState({ toasts: [], announcement: '' })
  })

  it('mover troca o projeto e a contagem na hora', async () => {
    let finish: (value: { moved: number }) => void = () => undefined
    workflowsApi.move.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve
      }),
    )
    const { hook, workflows, projects } = setup()
    act(() => {
      hook.result.current.move.mutate({ ids: ['w2'], projectId: B })
    })
    await waitFor(() => {
      expect(workflows()).toEqual([A, B])
    })
    expect(projects()?.items.map((item) => item.workflowCount)).toEqual([1, 1, 0])
    expect(projects()?.unassignedCount).toBe(0)
    await act(async () => {
      finish({ moved: 1 })
      await Promise.resolve()
    })
    expect(workflowsApi.move).toHaveBeenCalledWith(['w2'], B)
    await waitFor(() => {
      expect(useToastStore.getState().toasts.at(-1)).toMatchObject({ kind: 'success' })
    })
  })

  it('mover desfaz e avisa quando o servidor recusa', async () => {
    workflowsApi.move.mockRejectedValueOnce(failure())
    const { hook, workflows, projects } = setup()
    await act(async () => {
      await hook.result.current.move
        .mutateAsync({ ids: ['w1', 'w2'], projectId: null })
        .catch(() => undefined)
    })
    expect(workflows()).toEqual([A, null])
    expect(projects()).toEqual(PROJECTS)
    expect(useToastStore.getState().toasts.at(-1)).toMatchObject({ kind: 'error' })
  })

  it('mover mais de 100 manda em lotes', async () => {
    workflowsApi.move.mockImplementation((ids: string[]) => Promise.resolve({ moved: ids.length }))
    const { hook } = setup()
    const ids = Array.from({ length: 150 }, (_, index) => `x${String(index)}`)
    await act(async () => {
      await hook.result.current.move.mutateAsync({ ids, projectId: A })
    })
    expect(workflowsApi.move).toHaveBeenCalledTimes(2)
    expect(workflowsApi.move.mock.calls[0]?.[0]).toHaveLength(100)
    expect(workflowsApi.move.mock.calls[1]?.[0]).toHaveLength(50)
  })

  it('reordenar aplica a ordem na hora e manda o vizinho anterior', async () => {
    let finish: (value: ProjectSummary) => void = () => undefined
    projectsApi.update.mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve
      }),
    )
    const { hook, projects } = setup()
    const plan = reorderProjects(PROJECTS.items, C, A)
    expect(plan).not.toBeNull()
    if (plan === null) return
    act(() => {
      hook.result.current.reorder.mutate({ id: C, after: plan.after, order: plan.projects })
    })
    await waitFor(() => {
      expect(projects()?.items.map((item) => item.id)).toEqual([C, A, B])
    })
    expect(projectsApi.update).toHaveBeenCalledWith(C, { after: null })
    await act(async () => {
      finish(project(C, 'Gama', 0, 0))
      await Promise.resolve()
    })
  })

  it('reordenar volta à ordem anterior se o servidor recusar', async () => {
    projectsApi.update.mockRejectedValueOnce(failure())
    projectsApi.list.mockReturnValue(new Promise(() => undefined))
    const { hook, projects } = setup()
    const plan = reorderProjects(PROJECTS.items, A, null)
    if (plan === null) throw new Error('plano esperado')
    await act(async () => {
      await hook.result.current.reorder
        .mutateAsync({ id: A, after: plan.after, order: plan.projects })
        .catch(() => undefined)
    })
    expect(projects()?.items.map((item) => item.id)).toEqual([A, B, C])
    expect(useToastStore.getState().toasts.at(-1)).toMatchObject({ kind: 'error' })
  })

  it('excluir some na hora e o Desfazer chama restore', async () => {
    projectsApi.remove.mockResolvedValueOnce({
      movedWorkflowIds: ['w1'],
      restorableUntil: '2026-12-01T13:00:00.000Z',
    })
    projectsApi.restore.mockResolvedValueOnce(PROJECTS.items[0])
    const { hook, projects } = setup()
    const target = PROJECTS.items[0]
    if (target === undefined) throw new Error('projeto esperado')
    await act(async () => {
      await hook.result.current.remove.mutateAsync(target)
    })
    expect(projects()?.items.map((item) => item.id)).toEqual([B, C])
    expect(projects()?.unassignedCount).toBe(2)
    const undo = useToastStore.getState().toasts.at(-1)
    expect(undo?.action?.label).toBe('Desfazer')
    await act(async () => {
      undo?.action?.run()
      await Promise.resolve()
    })
    await waitFor(() => {
      expect(projectsApi.restore).toHaveBeenCalledWith(A)
    })
  })
})
