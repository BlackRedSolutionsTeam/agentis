import { useCallback, useEffect, useRef, useState } from 'react'
import { useConfig } from '@/shared/api/useConfig'
import { loadTurnstile, type TurnstileApi } from './turnstile'

export const CAPTCHA_HEADER = 'x-captcha-response'

export interface Captcha {
  enabled: boolean
  token: string | null
  failed: boolean
  attach: (element: HTMLDivElement | null) => void
  headers: () => Record<string, string> | undefined
  reset: () => void
}

export function useCaptcha(): Captcha {
  const { config } = useConfig()
  const siteKey = config.captchaSiteKey
  const [container, setContainer] = useState<HTMLDivElement | null>(null)
  const apiRef = useRef<TurnstileApi | null>(null)
  const widgetRef = useRef<string | null>(null)
  const [token, setToken] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    if (siteKey === null || container === null) return
    let cancelled = false
    loadTurnstile()
      .then((api) => {
        if (cancelled) return
        apiRef.current = api
        widgetRef.current = api.render(container, {
          sitekey: siteKey,
          theme: 'dark',
          language: 'pt-br',
          size: 'flexible',
          callback: (value) => {
            setFailed(false)
            setToken(value)
          },
          'expired-callback': () => {
            setToken(null)
          },
          'error-callback': () => {
            setToken(null)
            setFailed(true)
          },
        })
      })
      .catch(() => {
        if (!cancelled) setFailed(true)
      })
    return () => {
      cancelled = true
      const widgetId = widgetRef.current
      if (widgetId !== null) apiRef.current?.remove(widgetId)
      widgetRef.current = null
      setToken(null)
    }
  }, [siteKey, container])

  const headers = useCallback(
    () => (token === null ? undefined : { [CAPTCHA_HEADER]: token }),
    [token],
  )

  const reset = useCallback(() => {
    setToken(null)
    const widgetId = widgetRef.current
    if (widgetId !== null) apiRef.current?.reset(widgetId)
  }, [])

  return { enabled: siteKey !== null, token, failed, attach: setContainer, headers, reset }
}

export const CAPTCHA_PENDING = 'Aguarde a verificação de segurança terminar.'
export const CAPTCHA_FAILED = 'A verificação de segurança não carregou. Recarregue a página.'

export function captchaBlock(captcha: Captcha): string | null {
  if (!captcha.enabled || captcha.token !== null) return null
  return captcha.failed ? CAPTCHA_FAILED : CAPTCHA_PENDING
}
