import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { errorMessage } from '@/shared/api/http'
import { queryKeys } from '@/shared/api/queryKeys'
import type { ImportResult } from '@/shared/api/contract'
import {
  patchWorkflowList,
  replaceWorkflowItem,
  WORKFLOW_LIST_KEY,
} from '@/shared/api/workflowCache'
import { API_PAGE_SIZE, workflowListQuery } from '@/shared/api/workflowList'
import { workflowsApi } from '@/shared/api/workflowsApi'
import { toast } from '@/shared/ui/toastStore'
import { UNDO_WINDOW_MS } from '@/shared/motion'

export { API_PAGE_SIZE }

export function useWorkflowList() {
  return useQuery(workflowListQuery)
}

export function useWorkflowActions() {
  const client = useQueryClient()

  const create = useMutation({
    mutationFn: (input: { name?: string; example?: boolean; projectId?: string | null }) =>
      workflowsApi.create(input),
    onSuccess: () =>
      Promise.all([
        client.invalidateQueries({ queryKey: queryKeys.workflows }),
        client.invalidateQueries({ queryKey: queryKeys.projects }),
      ]),
  })

  const rename = useMutation({
    mutationFn: (input: { id: string; name: string }) =>
      workflowsApi.patch(input.id, { name: input.name }),
    onMutate: (input) => ({
      previous: patchWorkflowList(client, (items) =>
        items.map((item) => (item.id === input.id ? { ...item, name: input.name } : item)),
      ),
    }),
    onError: (cause, _input, context) => {
      if (context?.previous !== undefined) client.setQueryData(WORKFLOW_LIST_KEY, context.previous)
      toast(errorMessage(cause, 'Não foi possível renomear.'), { kind: 'error' })
    },
    onSuccess: (summary) => {
      patchWorkflowList(client, (items) => replaceWorkflowItem(items, summary))
    },
  })

  const duplicate = useMutation({
    mutationFn: (input: { id: string; name?: string }) =>
      workflowsApi.duplicate(input.id, input.name),
    onSuccess: (summary) => {
      patchWorkflowList(client, (items) => replaceWorkflowItem(items, summary))
      void client.invalidateQueries({ queryKey: queryKeys.projects })
    },
    onError: (cause) => {
      toast(errorMessage(cause, 'Não foi possível duplicar.'), { kind: 'error' })
    },
  })

  const restore = useMutation({
    mutationFn: (id: string) => workflowsApi.restore(id),
    onSuccess: (summary) => {
      patchWorkflowList(client, (items) => replaceWorkflowItem(items, summary))
      void client.invalidateQueries({ queryKey: queryKeys.projects })
    },
    onError: (cause) => {
      toast(errorMessage(cause, 'Não foi possível desfazer a exclusão.'), { kind: 'error' })
      void client.invalidateQueries({ queryKey: queryKeys.workflows })
    },
  })

  const remove = useMutation({
    mutationFn: (id: string) => workflowsApi.remove(id),
    onMutate: (id) => ({
      previous: patchWorkflowList(client, (items) => items.filter((item) => item.id !== id)),
    }),
    onError: (cause, _id, context) => {
      if (context?.previous !== undefined) client.setQueryData(WORKFLOW_LIST_KEY, context.previous)
      toast(errorMessage(cause, 'Não foi possível excluir.'), { kind: 'error' })
    },
    onSuccess: (_data, id, context) => {
      const removed = context.previous?.find((item) => item.id === id)
      toast('Workflow excluído', {
        durationMs: UNDO_WINDOW_MS,
        action: {
          label: 'Desfazer',
          run: () => {
            restore.mutate(id)
          },
        },
      })
      if (removed === undefined) void client.invalidateQueries({ queryKey: queryKeys.workflows })
      void client.invalidateQueries({ queryKey: queryKeys.projects })
    },
  })

  const importFile = useMutation({
    mutationFn: (input: { text: string; projectId: string | null }): Promise<ImportResult> =>
      workflowsApi.importAgentFile(input.text, input.projectId),
    onSuccess: (result) => {
      patchWorkflowList(client, (items) => replaceWorkflowItem(items, result.summary))
      void client.invalidateQueries({ queryKey: queryKeys.projects })
    },
  })

  return { create, rename, duplicate, remove, restore, importFile }
}
