import type { WorkflowList, WorkflowSummary } from './contract'
import { WORKFLOW_LIST_KEY } from './workflowCache'
import { workflowsApi, type ListParams } from './workflowsApi'

export const API_PAGE_SIZE = 100

export async function fetchAllWorkflows(api: {
  list: (params?: ListParams) => Promise<WorkflowList>
}): Promise<WorkflowSummary[]> {
  const first = await api.list({ limit: API_PAGE_SIZE, offset: 0 })
  const items = [...first.items]
  while (items.length < first.total) {
    const page = await api.list({ limit: API_PAGE_SIZE, offset: items.length })
    if (page.items.length === 0) break
    items.push(...page.items)
  }
  return items
}

export const workflowListQuery = {
  queryKey: WORKFLOW_LIST_KEY,
  queryFn: (): Promise<WorkflowSummary[]> => fetchAllWorkflows(workflowsApi),
}
