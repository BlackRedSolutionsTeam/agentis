import { apiJson } from './http'
import {
  communityListingDetailSchema,
  communityListingPageSchema,
  communityStarResultSchema,
  communityStatusResultSchema,
  workflowSummarySchema,
  type CommunityListingDetail,
  type CommunityListingPage,
  type CommunitySort,
  type CommunityStarResult,
  type CommunityStatus,
  type WorkflowSummary,
} from './contract'

export interface CommunityListParams {
  q?: string
  sort?: CommunitySort
  limit?: number
  offset?: number
}

export function communityQuery(params: CommunityListParams): string {
  const query = new URLSearchParams()
  if (params.q !== undefined && params.q.trim() !== '') query.set('q', params.q.trim())
  if (params.sort !== undefined) query.set('sort', params.sort)
  if (params.limit !== undefined) query.set('limit', String(params.limit))
  if (params.offset !== undefined) query.set('offset', String(params.offset))
  const text = query.toString()
  return text === '' ? '' : `?${text}`
}

function listingPath(listingId: string, suffix = ''): string {
  return `/api/community/${encodeURIComponent(listingId)}${suffix}`
}

function workflowPath(workflowId: string, suffix: string): string {
  return `/api/workflows/${encodeURIComponent(workflowId)}${suffix}`
}

export const communityApi = {
  list: (params: CommunityListParams = {}): Promise<CommunityListingPage> =>
    apiJson(`/api/community${communityQuery(params)}`, communityListingPageSchema),

  get: (listingId: string): Promise<CommunityListingDetail> =>
    apiJson(listingPath(listingId), communityListingDetailSchema),

  star: (listingId: string): Promise<CommunityStarResult> =>
    apiJson(listingPath(listingId, '/star'), communityStarResultSchema, { method: 'PUT' }),

  unstar: (listingId: string): Promise<CommunityStarResult> =>
    apiJson(listingPath(listingId, '/star'), communityStarResultSchema, { method: 'DELETE' }),

  importListing: (listingId: string, projectId: string | null): Promise<WorkflowSummary> =>
    apiJson(listingPath(listingId, '/import'), workflowSummarySchema, {
      method: 'POST',
      json: { projectId },
    }),

  status: (workflowId: string): Promise<CommunityStatus | null> =>
    apiJson(workflowPath(workflowId, '/community'), communityStatusResultSchema),

  setShared: (workflowId: string, shared: boolean): Promise<CommunityStatus | null> =>
    apiJson(workflowPath(workflowId, '/community'), communityStatusResultSchema, {
      method: 'PUT',
      json: { shared },
    }),

  detach: (workflowId: string): Promise<WorkflowSummary> =>
    apiJson(workflowPath(workflowId, '/detach'), workflowSummarySchema, { method: 'POST' }),
}
