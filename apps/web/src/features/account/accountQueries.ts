import { useQuery } from '@tanstack/react-query'
import { authClient } from '@/features/auth'
import { queryKeys } from '@/shared/api/queryKeys'

export interface LinkedAccount {
  id: string
  providerId: string
}

export function useAccounts() {
  return useQuery({
    queryKey: queryKeys.accounts,
    queryFn: async (): Promise<LinkedAccount[]> => {
      const result = await authClient.listAccounts()
      if (result.error !== null) throw new Error(result.error.message ?? 'Falha ao listar contas.')
      return result.data.map((account) => ({ id: account.id, providerId: account.providerId }))
    },
  })
}

export interface SessionRow {
  token: string
  userAgent: string | null
  ipAddress: string | null
  updatedAt: Date
}

export function useSessions() {
  return useQuery({
    queryKey: queryKeys.sessions,
    queryFn: async (): Promise<SessionRow[]> => {
      const result = await authClient.listSessions()
      if (result.error !== null) throw new Error(result.error.message ?? 'Falha ao listar sessões.')
      return result.data.map((item) => ({
        token: item.token,
        userAgent: item.userAgent ?? null,
        ipAddress: item.ipAddress ?? null,
        updatedAt: new Date(item.updatedAt),
      }))
    },
  })
}

export function hasPassword(accounts: readonly LinkedAccount[] | undefined): boolean {
  return accounts?.some((account) => account.providerId === 'credential') ?? false
}
