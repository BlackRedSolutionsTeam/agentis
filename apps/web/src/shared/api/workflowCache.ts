import type { QueryClient } from '@tanstack/react-query'
import type { WorkflowSummary } from './contract'
import { queryKeys } from './queryKeys'

export const WORKFLOW_LIST_KEY = [...queryKeys.workflows, 'all'] as const

export function patchWorkflowList(
  client: QueryClient,
  update: (items: WorkflowSummary[]) => WorkflowSummary[],
): WorkflowSummary[] | undefined {
  const previous = client.getQueryData<WorkflowSummary[]>(WORKFLOW_LIST_KEY)
  if (previous !== undefined) client.setQueryData(WORKFLOW_LIST_KEY, update(previous))
  return previous
}

export function replaceWorkflowItem(
  items: WorkflowSummary[],
  next: WorkflowSummary,
): WorkflowSummary[] {
  const exists = items.some((item) => item.id === next.id)
  return exists ? items.map((item) => (item.id === next.id ? next : item)) : [next, ...items]
}

export function cacheSavedWorkflow(client: QueryClient, summary: WorkflowSummary): void {
  patchWorkflowList(client, (items) => replaceWorkflowItem(items, summary))
}
