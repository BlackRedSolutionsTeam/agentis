import { useState, type ReactNode } from 'react'
import { useConfig } from '@/shared/api/useConfig'
import { Button } from '@/shared/ui/Button'
import { Spinner } from '@/shared/ui/Spinner'
import { authClient } from './authClient'
import { GitHubMark, GoogleMark } from './BrandIcons'
import { describeAuthError } from './authErrors'
import { providerHint, type SocialProvider } from './providerHint'

type Provider = SocialProvider

const PROVIDERS: readonly { id: Provider; label: string; mark: ReactNode; env: string }[] = [
  {
    id: 'google',
    label: 'Google',
    mark: <GoogleMark />,
    env: 'GOOGLE_CLIENT_ID e GOOGLE_CLIENT_SECRET',
  },
  {
    id: 'github',
    label: 'GitHub',
    mark: <GitHubMark />,
    env: 'GITHUB_CLIENT_ID e GITHUB_CLIENT_SECRET',
  },
]

interface SocialButtonsProps {
  callbackPath: string
  onError: (message: string) => void
  onBusyChange?: (busy: boolean) => void
}

export function SocialButtons({ callbackPath, onError, onBusyChange }: SocialButtonsProps) {
  const { config } = useConfig()
  const [busy, setBusy] = useState<Provider | null>(null)
  const dev = import.meta.env.DEV
  const visible = PROVIDERS.filter((provider) => dev || config.providers[provider.id])
  if (visible.length === 0) return null

  async function start(provider: Provider): Promise<void> {
    setBusy(provider)
    onBusyChange?.(true)
    const result = await authClient.signIn.social({
      provider,
      callbackURL: callbackPath,
      errorCallbackURL: window.location.pathname,
    })
    if (result.error !== null) {
      setBusy(null)
      onBusyChange?.(false)
      onError(describeAuthError(result.error, 'social').message)
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="text-text-3 flex items-center gap-3 text-xs" aria-hidden="true">
        <span className="bg-border h-px flex-1" />
        ou
        <span className="bg-border h-px flex-1" />
      </div>
      <div className="grid grid-cols-2 gap-2">
        {visible.map((provider) => {
          const enabled = config.providers[provider.id]
          const hint = enabled ? undefined : providerHint(provider.id)
          return (
            <span key={provider.id} title={hint} className="flex">
              <Button
                variant="secondary"
                disabled={!enabled || busy !== null}
                aria-disabled={!enabled || busy !== null}
                aria-label={`Continuar com ${provider.label}`}
                {...(hint === undefined ? {} : { 'aria-describedby': `hint-${provider.id}` })}
                onClick={() => {
                  void start(provider.id)
                }}
                className="h-11 w-full text-sm"
              >
                {busy === provider.id ? <Spinner size={18} /> : provider.mark}
                {provider.label}
              </Button>
            </span>
          )
        })}
      </div>
      {dev &&
        visible
          .filter((provider) => !config.providers[provider.id])
          .map((provider) => (
            <p key={provider.id} id={`hint-${provider.id}`} className="text-text-3 text-[11px]">
              {provider.label} indisponível: defina {provider.env} no .env da API.
            </p>
          ))}
    </div>
  )
}
