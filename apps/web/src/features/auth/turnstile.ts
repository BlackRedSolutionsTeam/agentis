export interface TurnstileRenderOptions {
  sitekey: string
  theme: 'dark' | 'light' | 'auto'
  language: string
  size: 'normal' | 'flexible' | 'compact'
  callback: (token: string) => void
  'expired-callback': () => void
  'error-callback': () => void
}

export interface TurnstileApi {
  render: (container: HTMLElement, options: TurnstileRenderOptions) => string
  reset: (widgetId: string) => void
  remove: (widgetId: string) => void
}

declare global {
  interface Window {
    turnstile?: TurnstileApi
  }
}

const SCRIPT_URL = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'

let loading: Promise<TurnstileApi> | null = null

export function loadTurnstile(): Promise<TurnstileApi> {
  if (window.turnstile !== undefined) return Promise.resolve(window.turnstile)
  if (loading !== null) return loading
  loading = new Promise<TurnstileApi>((resolve, reject) => {
    const script = document.createElement('script')
    script.src = SCRIPT_URL
    script.async = true
    script.onload = () => {
      if (window.turnstile !== undefined) resolve(window.turnstile)
      else reject(new Error('Turnstile indisponível'))
    }
    script.onerror = () => {
      loading = null
      script.remove()
      reject(new Error('Turnstile indisponível'))
    }
    document.head.appendChild(script)
  })
  return loading
}
