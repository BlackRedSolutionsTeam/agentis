import { useQueryClient } from '@tanstack/react-query'
import { useCallback } from 'react'
import { useNavigate } from 'react-router'
import { authClient, AUTH_PATHS } from '@/features/auth'
import { toast } from '@/shared/ui/toastStore'

export function useSignOut(): () => Promise<void> {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  return useCallback(async () => {
    const result = await authClient.signOut()
    if (result.error !== null) {
      toast('Não foi possível sair agora. Tente de novo.', { kind: 'error' })
      return
    }
    queryClient.clear()
    void navigate(AUTH_PATHS.login, { replace: true })
    toast('Você saiu', { kind: 'success' })
  }, [navigate, queryClient])
}
