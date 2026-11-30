import { MutationCache, QueryCache, QueryClient } from '@tanstack/react-query'
import { isApiError } from './http'

const MAX_RETRIES = 2

export function createQueryClient(onUnauthorized: () => void): QueryClient {
  function check(error: unknown): void {
    if (!isApiError(error, 'unauthorized')) return
    client.clear()
    onUnauthorized()
  }
  const client = new QueryClient({
    queryCache: new QueryCache({ onError: check }),
    mutationCache: new MutationCache({ onError: check }),
    defaultOptions: {
      queries: {
        staleTime: 15_000,
        refetchOnWindowFocus: true,
        retry: (failureCount, error) => {
          if (isApiError(error) && error.status >= 400 && error.status < 500) return false
          return failureCount < MAX_RETRIES
        },
      },
      mutations: { retry: false },
    },
  })
  return client
}
