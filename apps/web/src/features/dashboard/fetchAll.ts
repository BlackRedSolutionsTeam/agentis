import type { WorkflowList, WorkflowSummary } from '@/shared/api/contract'
import type { ListParams } from '@/shared/api/workflowsApi'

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
