import { useQuery } from '@tanstack/react-query'
import type { AppConfig } from './contract'
import { configApi, FALLBACK_CONFIG } from './configApi'
import { queryKeys } from './queryKeys'

export interface ConfigState {
  config: AppConfig
  loaded: boolean
}

export function useConfig(): ConfigState {
  const query = useQuery({
    queryKey: queryKeys.config,
    queryFn: configApi.get,
    staleTime: 5 * 60_000,
    retry: 1,
  })
  return { config: query.data ?? FALLBACK_CONFIG, loaded: query.isSuccess }
}
