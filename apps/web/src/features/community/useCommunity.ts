import {
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type InfiniteData,
  type QueryClient,
  type QueryKey,
} from '@tanstack/react-query'
import { useNavigate } from 'react-router'
import { workflowPath } from '@/app/appNav'
import { communityApi } from '@/shared/api/communityApi'
import type {
  CommunityListing,
  CommunityListingDetail,
  CommunityListingPage,
  CommunityStatus,
  WorkflowSummary,
} from '@/shared/api/contract'
import { errorMessage, isApiError } from '@/shared/api/http'
import { queryKeys } from '@/shared/api/queryKeys'
import { patchWorkflowList, replaceWorkflowItem } from '@/shared/api/workflowCache'
import { toast } from '@/shared/ui/toastStore'
import { PAGE_SIZE, toggleStar, type CommunityParams } from './communityParams'

type ListingUpdate = <T extends CommunityListing>(listing: T) => T

const LIST_PREFIX = [...queryKeys.community, 'list'] as const

export function useCommunityList(params: CommunityParams) {
  return useInfiniteQuery({
    queryKey: queryKeys.communityList(params),
    queryFn: ({ pageParam }) =>
      communityApi.list({ q: params.q, sort: params.sort, limit: PAGE_SIZE, offset: pageParam }),
    initialPageParam: 0,
    getNextPageParam: (last: CommunityListingPage) => {
      const next = last.offset + last.items.length
      return last.items.length > 0 && next < last.total ? next : undefined
    },
    placeholderData: keepPreviousData,
  })
}

export function useCommunityListing(listingId: string) {
  return useQuery({
    queryKey: queryKeys.communityListing(listingId),
    queryFn: () => communityApi.get(listingId),
  })
}

export function useCommunityStatus(workflowId: string, enabled: boolean) {
  return useQuery({
    queryKey: queryKeys.communityStatus(workflowId),
    queryFn: () => communityApi.status(workflowId),
    enabled,
  })
}

function patchListings(client: QueryClient, listingId: string, update: ListingUpdate): void {
  client.setQueriesData<InfiniteData<CommunityListingPage>>({ queryKey: LIST_PREFIX }, (data) =>
    data === undefined
      ? data
      : {
          ...data,
          pages: data.pages.map((page) => ({
            ...page,
            items: page.items.map((item) => (item.id === listingId ? update(item) : item)),
          })),
        },
  )
  client.setQueryData<CommunityListingDetail>(queryKeys.communityListing(listingId), (data) =>
    data === undefined ? data : update(data),
  )
}

type Snapshot = [QueryKey, unknown][]

function restore(client: QueryClient, snapshot: Snapshot | undefined): void {
  snapshot?.forEach(([key, data]) => {
    client.setQueryData(key, data)
  })
}

export interface StarInput {
  listingId: string
  starred: boolean
}

export function useStar() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (input: StarInput) =>
      input.starred ? communityApi.star(input.listingId) : communityApi.unstar(input.listingId),
    onMutate: async (input) => {
      await client.cancelQueries({ queryKey: queryKeys.community })
      const previous: Snapshot = client.getQueriesData({ queryKey: queryKeys.community })
      patchListings(client, input.listingId, (listing) => toggleStar(listing, input.starred))
      return { previous }
    },
    onError: (cause, _input, context) => {
      restore(client, context?.previous)
      toast(errorMessage(cause, 'Não foi possível atualizar a estrela.'), { kind: 'error' })
    },
    onSuccess: (result, input) => {
      patchListings(client, input.listingId, (listing) => ({
        ...listing,
        starredByMe: result.starred,
        starCount: result.starCount,
      }))
    },
  })
}

export interface ImportInput {
  listingId: string
  projectId: string | null
}

export function useImportListing() {
  const client = useQueryClient()
  const navigate = useNavigate()

  function openCopy(id: string): void {
    void navigate(workflowPath(id))
  }

  return useMutation({
    mutationFn: (input: ImportInput) =>
      communityApi.importListing(input.listingId, input.projectId),
    onSuccess: (summary: WorkflowSummary, input) => {
      patchWorkflowList(client, (items) => replaceWorkflowItem(items, summary))
      patchListings(client, input.listingId, (listing) => ({
        ...listing,
        myCopyId: summary.id,
        copyCount: listing.copyCount + 1,
      }))
      void client.invalidateQueries({ queryKey: queryKeys.workflows })
      void client.invalidateQueries({ queryKey: queryKeys.projects })
      toast(`Importado como «${summary.name}»`, {
        kind: 'success',
        action: {
          label: 'Abrir',
          run: () => {
            openCopy(summary.id)
          },
        },
      })
    },
    onError: (cause, input) => {
      if (isApiError(cause, 'already_imported') && cause.workflowId !== null) {
        const copyId = cause.workflowId
        patchListings(client, input.listingId, (listing) => ({ ...listing, myCopyId: copyId }))
        toast('Você já tem uma cópia deste workflow.', {
          action: {
            label: 'Abrir sua cópia',
            run: () => {
              openCopy(copyId)
            },
          },
        })
        return
      }
      toast(errorMessage(cause, 'Não foi possível importar o workflow.'), { kind: 'error' })
    },
  })
}

function sourceRef(status: CommunityStatus | null, current: WorkflowSummary['community']) {
  if (status === null) return current ?? null
  return { kind: 'source' as const, listingId: status.listingId, shared: status.shared }
}

export function useSetShared(workflowId: string) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (shared: boolean) => communityApi.setShared(workflowId, shared),
    onSuccess: (status) => {
      client.setQueryData(queryKeys.communityStatus(workflowId), status)
      patchWorkflowList(client, (items) =>
        items.map((item) =>
          item.id === workflowId ? { ...item, community: sourceRef(status, item.community) } : item,
        ),
      )
      void client.invalidateQueries({ queryKey: LIST_PREFIX })
    },
  })
}

export function useDetach() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (workflowId: string) => communityApi.detach(workflowId),
    onSuccess: (summary) => {
      patchWorkflowList(client, (items) => replaceWorkflowItem(items, summary))
      void client.invalidateQueries({ queryKey: queryKeys.community })
    },
    onError: (cause) => {
      toast(errorMessage(cause, 'Não foi possível desvincular a cópia.'), { kind: 'error' })
    },
  })
}
