import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import type { AgentColor } from '@agentis/core'
import type { ProjectList, ProjectSummary, WorkflowSummary } from '@/shared/api/contract'
import { errorMessage } from '@/shared/api/http'
import { projectsApi } from '@/shared/api/projectsApi'
import { queryKeys } from '@/shared/api/queryKeys'
import { WORKFLOW_LIST_KEY } from '@/shared/api/workflowCache'
import { workflowsApi } from '@/shared/api/workflowsApi'
import { UNDO_WINDOW_MS } from '@/shared/motion'
import { toast } from '@/shared/ui/toastStore'
import { moveWorkflows, NO_PROJECT_LABEL, recountProjects, sortProjects } from './projectParams'
import { useProjectUi } from './projectUiStore'

const PROJECT_LIST_KEY = queryKeys.projects
const MOVE_BATCH = 100

function sortedList(data: ProjectList): ProjectList {
  return { ...data, items: sortProjects(data.items) }
}

export function useProjectList() {
  return useQuery({ queryKey: PROJECT_LIST_KEY, queryFn: projectsApi.list, select: sortedList })
}

function readProjects(client: QueryClient): ProjectList | undefined {
  return client.getQueryData<ProjectList>(PROJECT_LIST_KEY)
}

function writeProjects(client: QueryClient, update: (list: ProjectList) => ProjectList): void {
  const current = readProjects(client)
  if (current !== undefined) client.setQueryData(PROJECT_LIST_KEY, update(current))
}

function upsertProject(list: ProjectList, project: ProjectSummary): ProjectList {
  const exists = list.items.some((item) => item.id === project.id)
  return {
    ...list,
    items: exists
      ? list.items.map((item) => (item.id === project.id ? project : item))
      : [...list.items, project],
  }
}

interface Snapshot {
  projects: ProjectList | undefined
  workflows: WorkflowSummary[] | undefined
}

async function snapshot(client: QueryClient): Promise<Snapshot> {
  await Promise.all([
    client.cancelQueries({ queryKey: PROJECT_LIST_KEY }),
    client.cancelQueries({ queryKey: WORKFLOW_LIST_KEY }),
  ])
  return {
    projects: readProjects(client),
    workflows: client.getQueryData<WorkflowSummary[]>(WORKFLOW_LIST_KEY),
  }
}

function rollback(client: QueryClient, previous: Snapshot | undefined): void {
  if (previous === undefined) return
  if (previous.projects !== undefined) client.setQueryData(PROJECT_LIST_KEY, previous.projects)
  if (previous.workflows !== undefined) client.setQueryData(WORKFLOW_LIST_KEY, previous.workflows)
}

export interface MoveInput {
  ids: readonly string[]
  projectId: string | null
}

export interface ReorderInput {
  id: string
  after: string | null
  order: ProjectSummary[]
}

async function moveInBatches(ids: readonly string[], projectId: string | null): Promise<number> {
  let moved = 0
  for (let start = 0; start < ids.length; start += MOVE_BATCH) {
    const result = await workflowsApi.move(ids.slice(start, start + MOVE_BATCH), projectId)
    moved += result.moved
  }
  return moved
}

function destinationName(client: QueryClient, projectId: string | null): string {
  if (projectId === null) return NO_PROJECT_LABEL
  return readProjects(client)?.items.find((item) => item.id === projectId)?.name ?? 'o projeto'
}

export function useProjectActions() {
  const client = useQueryClient()

  const create = useMutation({
    mutationFn: (input: { name: string; color?: AgentColor }) => projectsApi.create(input),
    onSuccess: (project) => {
      writeProjects(client, (list) => upsertProject(list, project))
    },
  })

  const update = useMutation({
    mutationFn: (input: { id: string; name?: string; color?: AgentColor }) => {
      const { id, ...patch } = input
      return projectsApi.update(id, patch)
    },
    onMutate: async (input) => {
      const previous = await snapshot(client)
      writeProjects(client, (list) => ({
        ...list,
        items: list.items.map((item) =>
          item.id === input.id
            ? {
                ...item,
                ...(input.name === undefined ? {} : { name: input.name }),
                ...(input.color === undefined ? {} : { color: input.color }),
              }
            : item,
        ),
      }))
      return { previous }
    },
    onError: (cause, _input, context) => {
      rollback(client, context?.previous)
      toast(errorMessage(cause, 'Não foi possível alterar o projeto.'), { kind: 'error' })
    },
    onSuccess: (project) => {
      writeProjects(client, (list) => upsertProject(list, project))
    },
  })

  const reorder = useMutation({
    mutationFn: (input: ReorderInput) => projectsApi.update(input.id, { after: input.after }),
    onMutate: async (input) => {
      const previous = await snapshot(client)
      writeProjects(client, (list) => ({ ...list, items: input.order }))
      return { previous }
    },
    onError: (cause, _input, context) => {
      rollback(client, context?.previous)
      toast(errorMessage(cause, 'Não foi possível reordenar os projetos.'), { kind: 'error' })
    },
    onSettled: () => client.invalidateQueries({ queryKey: PROJECT_LIST_KEY }),
  })

  const move = useMutation({
    mutationFn: (input: MoveInput) => moveInBatches(input.ids, input.projectId),
    onMutate: async (input) => {
      const previous = await snapshot(client)
      if (previous.workflows !== undefined) {
        const next = moveWorkflows(previous.workflows, input.ids, input.projectId)
        client.setQueryData(WORKFLOW_LIST_KEY, next)
        writeProjects(client, (list) => recountProjects(list, next))
      }
      return { previous }
    },
    onError: (cause, _input, context) => {
      rollback(client, context?.previous)
      toast(errorMessage(cause, 'Não foi possível mover. Nada foi alterado.'), { kind: 'error' })
    },
    onSuccess: (_moved, input) => {
      const count = input.ids.length
      const subject = count === 1 ? 'Workflow movido' : `${count} workflows movidos`
      toast(`${subject} para «${destinationName(client, input.projectId)}»`, { kind: 'success' })
    },
  })

  const restore = useMutation({
    mutationFn: (id: string) => projectsApi.restore(id),
    onSuccess: (project) => {
      writeProjects(client, (list) => upsertProject(list, project))
      void client.invalidateQueries({ queryKey: PROJECT_LIST_KEY })
      void client.invalidateQueries({ queryKey: WORKFLOW_LIST_KEY })
    },
    onError: (cause) => {
      toast(errorMessage(cause, 'Não foi possível desfazer a exclusão.'), { kind: 'error' })
      void client.invalidateQueries({ queryKey: PROJECT_LIST_KEY })
    },
  })

  const remove = useMutation({
    mutationFn: (project: ProjectSummary) => projectsApi.remove(project.id),
    onMutate: async (project) => {
      const previous = await snapshot(client)
      useProjectUi.getState().markDeleted(project.id)
      writeProjects(client, (list) => ({
        items: list.items.filter((item) => item.id !== project.id),
        unassignedCount: list.unassignedCount + project.workflowCount,
      }))
      return { previous }
    },
    onError: (cause, _project, context) => {
      rollback(client, context?.previous)
      toast(errorMessage(cause, 'Não foi possível excluir o projeto.'), { kind: 'error' })
    },
    onSuccess: (_result, project) => {
      toast(`Projeto «${project.name}» excluído`, {
        durationMs: UNDO_WINDOW_MS,
        action: {
          label: 'Desfazer',
          run: () => {
            restore.mutate(project.id)
          },
        },
      })
    },
  })

  return { create, update, reorder, move, remove, restore }
}
