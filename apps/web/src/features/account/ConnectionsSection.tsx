import { useQueryClient } from '@tanstack/react-query'
import { useState, type ReactNode } from 'react'
import {
  authClient,
  describeAuthError,
  GitHubMark,
  GoogleMark,
  providerHint,
  type SocialProvider,
} from '@/features/auth'
import { queryKeys } from '@/shared/api/queryKeys'
import { useConfig } from '@/shared/api/useConfig'
import { Button } from '@/shared/ui/Button'
import { confirm } from '@/shared/ui/confirmStore'
import { Skeleton } from '@/shared/ui/Skeleton'
import { Spinner } from '@/shared/ui/Spinner'
import { toast } from '@/shared/ui/toastStore'
import { Block } from './Block'
import { useAccounts } from './accountQueries'

type Provider = SocialProvider

const PROVIDERS: readonly { id: Provider; label: string; mark: ReactNode }[] = [
  { id: 'google', label: 'Google', mark: <GoogleMark /> },
  { id: 'github', label: 'GitHub', mark: <GitHubMark /> },
]

export function ConnectionsSection() {
  const accounts = useAccounts()
  const { config } = useConfig()
  const client = useQueryClient()
  const [busy, setBusy] = useState<Provider | null>(null)
  const dev = import.meta.env.DEV

  async function connect(provider: Provider): Promise<void> {
    setBusy(provider)
    const result = await authClient.linkSocial({ provider, callbackURL: '/app/conta/conexoes' })
    if (result.error !== null) {
      setBusy(null)
      toast(describeAuthError(result.error, 'account').message, { kind: 'error' })
    }
  }

  async function disconnect(provider: Provider, label: string, accountId: string): Promise<void> {
    const answer = await confirm({
      title: `Desconectar ${label}?`,
      message: `Você não poderá mais entrar com ${label}.`,
      confirmLabel: 'Desconectar',
    })
    if (answer !== 'confirm') return
    setBusy(provider)
    const result = await authClient.unlinkAccount({ accountId })
    setBusy(null)
    if (result.error !== null) {
      toast(describeAuthError(result.error, 'account').message, { kind: 'error' })
      return
    }
    toast(`${label} desconectado`, { kind: 'success' })
    void client.invalidateQueries({ queryKey: queryKeys.accounts })
  }

  const total = accounts.data?.length ?? 0

  return (
    <Block title="Contas ligadas" description="Entre com um clique usando outra conta.">
      {accounts.isPending ? (
        <Skeleton className="h-24" />
      ) : accounts.isError ? (
        <p role="alert" className="text-err text-[13px]">
          Não foi possível carregar as contas ligadas.
        </p>
      ) : (
        <ul className="flex flex-col gap-2">
          {PROVIDERS.map((provider) => {
            const account = accounts.data.find((item) => item.providerId === provider.id)
            const linked = account !== undefined
            const available = config.providers[provider.id]
            const lastMethod = linked && total <= 1
            const visible = linked || available || dev
            if (!visible) return null
            return (
              <li
                key={provider.id}
                className="bg-surface-2 border-border flex flex-wrap items-center gap-3 rounded-lg border p-3"
              >
                {provider.mark}
                <div className="min-w-0 flex-1">
                  <p className="text-[13px] font-semibold">{provider.label}</p>
                  <p className="text-text-3 text-xs">
                    {linked
                      ? lastMethod
                        ? 'Ligado. Defina uma senha antes de desconectar.'
                        : 'Ligado'
                      : available
                        ? 'Não ligado'
                        : `Indisponível. ${providerHint(provider.id)}`}
                  </p>
                </div>
                <span title={!linked && !available ? providerHint(provider.id) : undefined}>
                  <Button
                    variant={linked ? 'ghost' : 'secondary'}
                    disabled={busy !== null || (linked ? lastMethod : !available)}
                    aria-disabled={busy !== null || (linked ? lastMethod : !available)}
                    onClick={() => {
                      if (account !== undefined)
                        void disconnect(provider.id, provider.label, account.id)
                      else void connect(provider.id)
                    }}
                    className="h-9 pointer-coarse:h-11"
                  >
                    {busy === provider.id && <Spinner size={14} />}
                    {linked ? 'Desconectar' : 'Conectar'}
                  </Button>
                </span>
              </li>
            )
          })}
        </ul>
      )}
    </Block>
  )
}
