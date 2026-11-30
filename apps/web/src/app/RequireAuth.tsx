import { Navigate, Outlet, useLocation } from 'react-router'
import { authClient, loginUrl } from '@/features/auth'
import { BootScreen } from '@/shared/ui/BootScreen'

export function RequireAuth() {
  const session = authClient.useSession()
  const location = useLocation()
  if (session.isPending) return <BootScreen message="Conferindo sua sessão…" />
  if (session.data === null && session.error !== null) {
    return (
      <BootScreen
        error="Sem conexão com o servidor."
        title="Não foi possível conferir sua sessão"
        onRetry={() => {
          void session.refetch()
        }}
      />
    )
  }
  if (session.data === null) {
    return <Navigate to={loginUrl(`${location.pathname}${location.search}`)} replace />
  }
  return <Outlet />
}
