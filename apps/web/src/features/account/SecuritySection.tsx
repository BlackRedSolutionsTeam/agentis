import { useCallback, useState, type FormEvent } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import {
  authClient,
  checkAll,
  describeAuthError,
  FormAlert,
  PasswordField,
  StrengthMeter,
  useField,
  validateConfirmation,
  validateCurrentPassword,
  validateNewPassword,
} from '@/features/auth'
import { queryKeys } from '@/shared/api/queryKeys'
import { useConfig } from '@/shared/api/useConfig'
import { Button } from '@/shared/ui/Button'
import { toast } from '@/shared/ui/toastStore'
import { Block } from './Block'
import { hasPassword, useAccounts } from './accountQueries'
import { SaveButton } from './SaveButton'
import { Spinner } from '@/shared/ui/Spinner'

export function SecuritySection() {
  const accounts = useAccounts()
  const session = authClient.useSession()
  const client = useQueryClient()
  const { config } = useConfig()
  const policy = config.password
  const validateNew = useCallback((value: string) => validateNewPassword(value, policy), [policy])
  const current = useField('', validateCurrentPassword)
  const next = useField('', validateNew)
  const confirmation = useField('', (value) => validateConfirmation(next.value, value))
  const [revokeOthers, setRevokeOthers] = useState(true)
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  const [shakeKey, setShakeKey] = useState(0)
  const [sending, setSending] = useState(false)
  const email = session.data?.user.email ?? ''

  async function submit(event: FormEvent): Promise<void> {
    event.preventDefault()
    if (busy) return
    const valid = checkAll([
      { id: 'sec-current', field: current },
      { id: 'sec-new', field: next },
      { id: 'sec-confirm', field: confirmation },
    ])
    if (!valid) return
    setBusy(true)
    setFailure(null)
    setSaved(false)
    const result = await authClient.changePassword({
      currentPassword: current.value,
      newPassword: next.value,
      revokeOtherSessions: revokeOthers,
    })
    setBusy(false)
    if (result.error !== null) {
      const problem = describeAuthError(result.error, 'password')
      if (problem.kind === 'credentials') current.setError(problem.message)
      else if (problem.kind === 'weak-password') next.setError(problem.message)
      else setFailure(problem.message)
      setShakeKey((value) => value + 1)
      return
    }
    current.reset()
    next.reset()
    confirmation.reset()
    setSaved(true)
    toast('Senha alterada', { kind: 'success' })
    void client.invalidateQueries({ queryKey: queryKeys.sessions })
  }

  async function sendSetPasswordLink(): Promise<void> {
    setSending(true)
    const result = await authClient.requestPasswordReset({ email, redirectTo: '/redefinir-senha' })
    setSending(false)
    if (result.error !== null) toast('Não foi possível enviar o link agora.', { kind: 'error' })
    else toast('Enviamos um link para definir sua senha.', { kind: 'success' })
  }

  if (accounts.isPending)
    return (
      <Block title="Segurança">
        <div className="skeleton h-24 rounded-md" />
      </Block>
    )

  if (!hasPassword(accounts.data)) {
    return (
      <Block
        title="Definir uma senha"
        description="Você entra pelo Google ou GitHub. Defina uma senha para ter outra forma de acesso."
      >
        <div>
          <Button
            variant="primary"
            disabled={sending}
            onClick={() => void sendSetPasswordLink()}
            className="h-10 pointer-coarse:h-11"
          >
            {sending && <Spinner size={14} />}
            Enviar link para definir senha
          </Button>
        </div>
      </Block>
    )
  }

  return (
    <form
      noValidate
      onSubmit={(event) => {
        void submit(event)
      }}
    >
      <Block
        title="Trocar senha"
        description="Use uma senha que você não usa em outro lugar."
        footer={<SaveButton busy={busy} dirty saved={saved} label="Trocar senha" />}
      >
        <FormAlert message={failure} shakeKey={shakeKey} />
        <PasswordField
          id="sec-current"
          label="Senha atual"
          field={current}
          autoComplete="current-password"
        />
        <div className="flex flex-col gap-2">
          <PasswordField id="sec-new" label="Nova senha" field={next} autoComplete="new-password" />
          <StrengthMeter password={next.value} policy={policy} />
        </div>
        <PasswordField
          id="sec-confirm"
          label="Repita a nova senha"
          field={confirmation}
          autoComplete="new-password"
          match={confirmation.value !== '' && confirmation.value === next.value}
        />
        <label className="flex min-h-10 items-center gap-2 text-[13px] pointer-coarse:min-h-11">
          <input
            type="checkbox"
            checked={revokeOthers}
            onChange={(event) => {
              setRevokeOthers(event.target.checked)
            }}
            className="accent-agent size-4"
          />
          Encerrar as outras sessões
        </label>
      </Block>
    </form>
  )
}
