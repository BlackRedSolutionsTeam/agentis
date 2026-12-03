import { useState, type FormEvent } from 'react'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router'
import { useConfig } from '@/shared/api/useConfig'
import { cn } from '@/shared/ui/cn'
import { authClient } from './authClient'
import { FormAlert, PasswordField, SubmitButton, TextField } from './AuthFields'
import { AuthPage, LINK_CLASS } from './AuthPage'
import { describeAuthError, describeProviderError } from './authErrors'
import { AUTH_PATHS } from './authRoutes'
import { nextPath, validateCurrentPassword, validateEmail } from './authRules'
import { SocialButtons } from './SocialButtons'
import { CaptchaBox } from './CaptchaBox'
import { captchaBlock, useCaptcha } from './useCaptcha'
import { checkAll, useField } from './useField'

const RATE_LIMIT_COOLDOWN_S = 30

export function LoginPage() {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const session = authClient.useSession()
  useConfig()
  const next = nextPath(params.get('next'))
  const email = useField('', validateEmail)
  const password = useField('', validateCurrentPassword)
  const [busy, setBusy] = useState(false)
  const [socialBusy, setSocialBusy] = useState(false)
  const [failure, setFailure] = useState<string | null>(
    describeProviderError(params.get('error'), params.get('provider')),
  )
  const [shakeKey, setShakeKey] = useState(0)
  const [blockedUntil, setBlockedUntil] = useState<number | null>(null)
  const captcha = useCaptcha()

  if (session.data !== null && !session.isPending) return <Navigate to={next} replace />

  const notice =
    params.get('reset') === '1'
      ? 'Senha alterada. Entre com a nova senha.'
      : params.get('verified') === '1'
        ? 'E-mail confirmado.'
        : null

  async function submit(event: FormEvent): Promise<void> {
    event.preventDefault()
    if (busy) return
    if (blockedUntil !== null && Date.now() < blockedUntil) return
    if (
      !checkAll([
        { id: 'login-email', field: email },
        { id: 'login-password', field: password },
      ])
    ) {
      return
    }
    const blocked = captchaBlock(captcha)
    if (blocked !== null) {
      setFailure(blocked)
      setShakeKey((value) => value + 1)
      return
    }
    setBusy(true)
    setFailure(null)
    const result = await authClient.signIn.email({
      email: email.value.trim(),
      password: password.value,
      fetchOptions: { headers: captcha.headers() },
    })
    captcha.reset()
    if (result.error === null) {
      await session.refetch()
      void navigate(next, { replace: true })
      return
    }
    setBusy(false)
    const problem = describeAuthError(result.error, 'sign-in')
    if (problem.kind === 'unverified') {
      void navigate(AUTH_PATHS.verify, { state: { email: email.value.trim() } })
      return
    }
    if (problem.kind === 'rate-limit') {
      setBlockedUntil(Date.now() + RATE_LIMIT_COOLDOWN_S * 1000)
    }
    setFailure(problem.message)
    setShakeKey((value) => value + 1)
  }

  return (
    <AuthPage
      title="Entrar"
      subtitle="Acesse seus workflows de agentes."
      footer={
        <>
          Não tem conta?{' '}
          <Link to={AUTH_PATHS.signUp} className={LINK_CLASS}>
            Criar conta
          </Link>
        </>
      }
    >
      <div
        className={cn(
          'flex flex-col gap-5 transition-opacity duration-(--dur-fast)',
          socialBusy && 'opacity-60',
        )}
      >
        <FormAlert message={notice} tone="success" />
        <FormAlert message={failure} shakeKey={shakeKey} />
        <form
          noValidate
          onSubmit={(event) => {
            void submit(event)
          }}
          className="flex flex-col gap-4"
        >
          <TextField
            id="login-email"
            label="E-mail"
            field={email}
            type="email"
            inputMode="email"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            data-autofocus
          />
          <PasswordField
            id="login-password"
            label="Senha"
            field={password}
            autoComplete="current-password"
            aside={
              <Link to={AUTH_PATHS.forgot} className={cn(LINK_CLASS, 'text-xs')}>
                Esqueci a senha
              </Link>
            }
          />
          <CaptchaBox enabled={captcha.enabled} attach={captcha.attach} />
          <SubmitButton busy={busy} idleLabel="Entrar" busyLabel="Entrando…" />
        </form>
        <SocialButtons callbackPath={next} onError={setFailure} onBusyChange={setSocialBusy} />
      </div>
    </AuthPage>
  )
}
