import { TriangleAlert } from 'lucide-react'
import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import { useConfig } from '@/shared/api/useConfig'
import { Button } from '@/shared/ui/Button'
import { authClient } from './authClient'
import { FormAlert, PasswordField, StrengthMeter, SubmitButton } from './AuthFields'
import { AuthPage, LINK_CLASS } from './AuthPage'
import { describeAuthError } from './authErrors'
import { AUTH_PATHS } from './authRoutes'
import { validateConfirmation, validateNewPassword } from './authRules'
import { checkAll, useField } from './useField'

function readToken(): string | null {
  const params = new URLSearchParams(window.location.search)
  if (params.get('error') !== null) return null
  return params.get('token')
}

export function ResetPasswordPage() {
  const navigate = useNavigate()
  const { config } = useConfig()
  const policy = config.password
  const [token, setToken] = useState<string | null>(readToken)
  const validatePassword = useCallback(
    (value: string) => validateNewPassword(value, policy),
    [policy],
  )
  const password = useField('', validatePassword)
  const confirmField = useField('', (value) => validateConfirmation(password.value, value))
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  const [shakeKey, setShakeKey] = useState(0)

  useEffect(() => {
    if (window.location.search !== '') {
      window.history.replaceState(window.history.state, '', window.location.pathname)
    }
  }, [])

  if (token === null) {
    return (
      <AuthPage title="Link expirado ou já usado">
        <div className="flex flex-col items-start gap-4">
          <TriangleAlert size={36} className="text-warn" aria-hidden="true" />
          <p className="text-text-2 text-[13px]">
            Esse link de redefinição não vale mais. Peça um novo para continuar.
          </p>
          <Button
            variant="primary"
            data-autofocus
            onClick={() => {
              void navigate(AUTH_PATHS.forgot)
            }}
            className="h-11 w-full text-sm"
          >
            Pedir novo link
          </Button>
        </div>
      </AuthPage>
    )
  }

  async function submit(event: FormEvent): Promise<void> {
    event.preventDefault()
    if (busy || token === null) return
    if (
      !checkAll([
        { id: 'reset-password', field: password },
        { id: 'reset-confirm', field: confirmField },
      ])
    ) {
      return
    }
    setBusy(true)
    setFailure(null)
    const result = await authClient.resetPassword({ newPassword: password.value, token })
    if (result.error === null) {
      void navigate(`${AUTH_PATHS.login}?reset=1`, { replace: true })
      return
    }
    setBusy(false)
    const problem = describeAuthError(result.error, 'reset')
    if (problem.kind === 'token') {
      setToken(null)
      return
    }
    if (problem.kind === 'weak-password') password.setError(problem.message)
    else setFailure(problem.message)
    setShakeKey((value) => value + 1)
  }

  return (
    <AuthPage
      title="Nova senha"
      subtitle="Escolha uma senha nova. Você será desconectado dos outros dispositivos."
      footer={
        <Link to={AUTH_PATHS.login} className={LINK_CLASS}>
          Voltar para entrar
        </Link>
      }
    >
      <FormAlert message={failure} shakeKey={shakeKey} />
      <form
        noValidate
        onSubmit={(event) => {
          void submit(event)
        }}
        className="flex flex-col gap-4"
      >
        <div className="flex flex-col gap-2">
          <PasswordField
            id="reset-password"
            label="Nova senha"
            field={password}
            autoComplete="new-password"
            autoFocus
          />
          <StrengthMeter password={password.value} policy={policy} />
        </div>
        <PasswordField
          id="reset-confirm"
          label="Repita a senha"
          field={confirmField}
          autoComplete="new-password"
          match={confirmField.value !== '' && confirmField.value === password.value}
        />
        <SubmitButton busy={busy} idleLabel="Salvar nova senha" busyLabel="Salvando…" />
      </form>
    </AuthPage>
  )
}
