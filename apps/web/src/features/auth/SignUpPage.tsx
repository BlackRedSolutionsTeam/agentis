import { useCallback, useState, type FormEvent } from 'react'
import { Link, Navigate, useNavigate } from 'react-router'
import { useConfig } from '@/shared/api/useConfig'
import { cn } from '@/shared/ui/cn'
import { authClient } from './authClient'
import { FormAlert, PasswordField, StrengthMeter, SubmitButton, TextField } from './AuthFields'
import { AuthPage, LINK_CLASS } from './AuthPage'
import { describeAuthError } from './authErrors'
import { AUTH_PATHS } from './authRoutes'
import { validateEmail, validateName, validateNewPassword } from './authRules'
import { SocialButtons } from './SocialButtons'
import { CaptchaBox } from './CaptchaBox'
import { captchaBlock, useCaptcha } from './useCaptcha'
import { checkAll, useField } from './useField'

export function SignUpPage() {
  const navigate = useNavigate()
  const session = authClient.useSession()
  const { config } = useConfig()
  const policy = config.password
  const validatePassword = useCallback(
    (value: string) => validateNewPassword(value, policy),
    [policy],
  )
  const name = useField('', validateName)
  const email = useField('', validateEmail)
  const password = useField('', validatePassword)
  const [busy, setBusy] = useState(false)
  const [socialBusy, setSocialBusy] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  const [exists, setExists] = useState(false)
  const [shakeKey, setShakeKey] = useState(0)
  const captcha = useCaptcha()

  if (session.data !== null && !session.isPending) return <Navigate to="/app" replace />

  async function submit(event: FormEvent): Promise<void> {
    event.preventDefault()
    if (busy) return
    const valid = checkAll([
      { id: 'signup-name', field: name },
      { id: 'signup-email', field: email },
      { id: 'signup-password', field: password },
    ])
    if (!valid) return
    const blocked = captchaBlock(captcha)
    if (blocked !== null) {
      setFailure(blocked)
      setShakeKey((value) => value + 1)
      return
    }
    setBusy(true)
    setFailure(null)
    setExists(false)
    const address = email.value.trim()
    const result = await authClient.signUp.email({
      name: name.value.trim(),
      email: address,
      password: password.value,
      fetchOptions: { headers: captcha.headers() },
    })
    captcha.reset()
    if (result.error !== null) {
      setBusy(false)
      const problem = describeAuthError(result.error, 'sign-up')
      if (problem.kind === 'weak-password') password.setError(problem.message)
      else setFailure(problem.message)
      setExists(problem.kind === 'exists')
      setShakeKey((value) => value + 1)
      return
    }
    const current = await authClient.getSession()
    if (current.data !== null) {
      await session.refetch()
      void navigate('/app', { replace: true })
      return
    }
    void navigate(AUTH_PATHS.verify, { state: { email: address } })
  }

  return (
    <AuthPage
      title="Criar conta"
      subtitle="Guarde seus workflows na nuvem e conecte sua IA."
      footer={
        <>
          Já tem conta?{' '}
          <Link to={AUTH_PATHS.login} className={LINK_CLASS}>
            Entrar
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
        <FormAlert message={failure} shakeKey={shakeKey}>
          {exists && (
            <Link to={AUTH_PATHS.login} className={cn(LINK_CLASS, 'mt-1 inline-block text-xs')}>
              Entrar com este e-mail
            </Link>
          )}
        </FormAlert>
        <form
          noValidate
          onSubmit={(event) => {
            void submit(event)
          }}
          className="flex flex-col gap-4"
        >
          <TextField
            id="signup-name"
            label="Nome"
            field={name}
            type="text"
            autoComplete="name"
            autoCapitalize="words"
            maxLength={80}
            data-autofocus
          />
          <TextField
            id="signup-email"
            label="E-mail"
            field={email}
            type="email"
            inputMode="email"
            autoComplete="email"
            autoCapitalize="none"
            spellCheck={false}
          />
          <div className="flex flex-col gap-2">
            <PasswordField
              id="signup-password"
              label="Senha"
              field={password}
              autoComplete="new-password"
            />
            <StrengthMeter password={password.value} policy={policy} />
          </div>
          <CaptchaBox enabled={captcha.enabled} attach={captcha.attach} />
          <SubmitButton busy={busy} idleLabel="Criar conta" busyLabel="Criando conta…" />
        </form>
        <SocialButtons callbackPath="/app" onError={setFailure} onBusyChange={setSocialBusy} />
      </div>
    </AuthPage>
  )
}
