import { authClient } from '@/features/auth'
import { useWorkspaceStore } from '@/features/workspace'
import { createQueryClient } from '@/shared/api/queryClient'

export const queryClient = createQueryClient(() => {
  useWorkspaceStore.getState().close()
  authClient.$store.notify('$sessionSignal')
})
