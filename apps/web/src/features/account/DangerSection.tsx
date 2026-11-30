import { useQuery, useQueryClient } from '@tanstack/react-query'
import { LogOut } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import {
  authClient,
  AUTH_PATHS,
  describeAuthError,
  FormAlert,
  PasswordField,
  useField,
  validateCurrentPassword,
} from '@/features/auth'
import { queryKeys } from '@/shared/api/queryKeys'
import { mcpTokensApi } from '@/shared/api/mcpTokensApi'
import { workflowsApi } from '@/shared/api/workflowsApi'
import { Button } from '@/shared/ui/Button'
import { cn } from '@/shared/ui/cn'
import { CONTROL_CLASS } from '@/shared/ui/Field'
import { Modal } from '@/shared/ui/Modal'
import { Spinner } from '@/shared/ui/Spinner'
import { toast } from '@/shared/ui/toastStore'
import { Block } from './Block'
import { hasPassword, useAccounts } from './accountQueries'
import { emailsMatch } from './emailMatch'
import { useSignOut } from './useSignOut'

interface DeleteDialogProps {
  open: boolean
  email: string
  withPassword: boolean
  onClose: () => void
}

function DeleteDialog({ open, email, withPassword, onClose }: DeleteDialogProps) {
  const [typed, setTyped] = useState('')
  const password = useField('', validateCurrentPassword)
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<string | null>(null)
  const [mailSent, setMailSent] = useState(false)
  const workflows = useQuery({
    queryKey: [...queryKeys.workflows, 'count'],
    queryFn: () => workflowsApi.list({ limit: 1 }),
    enabled: open,
  })
  const tokens = useQuery({
    queryKey: queryKeys.mcpTokens,
    queryFn: mcpTokensApi.list,
    enabled: open,
  })
  const match = emailsMatch(typed, email)

  async function submit(event: FormEvent): Promise<void> {
    event.preventDefault()
    if (!match || busy) return
    if (withPassword && !password.check()) return
    setBusy(true)
    setFailure(null)
    const result = await authClient.deleteUser(withPassword ? { password: password.value } : {})
    setBusy(false)
    if (result.error !== null) {
      const problem = describeAuthError(result.error, 'account')
      if (problem.kind === 'credentials') password.setError(problem.message)
      else setFailure(problem.message)
      return
    }
    setMailSent(true)
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Excluir conta"
      className="max-w-[440px]"
      sheetOnMobile
      dismissible={!busy}
    >
      {mailSent ? (
        <div className="flex flex-col gap-4 px-6 pt-3 pb-5 text-[13px]">
          <p className="text-text-2" role="status">
            Enviamos um link de confirmação para {email}. Abra-o para concluir a exclusão.
          </p>
          <div className="flex justify-end">
            <Button variant="primary" data-autofocus onClick={onClose}>
              Entendi
            </Button>
          </div>
        </div>
      ) : (
        <form
          noValidate
          onSubmit={(event) => {
            void submit(event)
          }}
          className="flex flex-col gap-4 px-6 pt-3 pb-5 text-[13px]"
        >
          <ul className="text-text-2 list-disc pl-5">
            <li>
              {workflows.data === undefined
                ? 'Seus workflows'
                : `${workflows.data.total} workflows`}{' '}
              serão apagados.
            </li>
            <li>
              {tokens.data === undefined
                ? 'Seus tokens de IA'
                : `${tokens.data.length} tokens de IA`}{' '}
              serão revogados.
            </li>
            <li>Não dá para desfazer.</li>
          </ul>
          <FormAlert message={failure} />
          <div className="flex flex-col gap-1.5">
            <label htmlFor="delete-confirm" className="text-text-2 text-xs font-medium">
              Digite <strong className="text-text">{email}</strong> para confirmar
            </label>
            <input
              id="delete-confirm"
              data-autofocus
              value={typed}
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              onChange={(event) => {
                setTyped(event.target.value)
              }}
              className={cn(
                CONTROL_CLASS,
                'h-10 text-base md:text-[13px]',
                match && 'border-ok focus-visible:outline-ok',
              )}
            />
          </div>
          {withPassword && (
            <PasswordField
              id="delete-password"
              label="Senha"
              field={password}
              autoComplete="current-password"
            />
          )}
          <div className="flex justify-end gap-2">
            <Button
              variant="ghost"
              onClick={onClose}
              disabled={busy}
              className="h-10 pointer-coarse:h-11"
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              variant="danger"
              disabled={!match || busy}
              className="h-10 pointer-coarse:h-11"
            >
              {busy && <Spinner size={14} />}
              Excluir conta permanentemente
            </Button>
          </div>
        </form>
      )}
    </Modal>
  )
}

export function DangerSection() {
  const session = authClient.useSession()
  const accounts = useAccounts()
  const signOut = useSignOut()
  const navigate = useNavigate()
  const client = useQueryClient()
  const [search, setSearch] = useSearchParams()
  const [open, setOpen] = useState(false)
  const handled = useRef(false)
  const email = session.data?.user.email ?? ''

  useEffect(() => {
    const token = search.get('excluir')
    if (token === null || handled.current) return
    handled.current = true
    const next = new URLSearchParams(search)
    next.delete('excluir')
    setSearch(next, { replace: true })
    void authClient.deleteUser({ token }).then((result) => {
      if (result.error !== null) {
        toast('Link expirado ou já usado. Peça a exclusão de novo.', { kind: 'error' })
        return
      }
      client.clear()
      void navigate(AUTH_PATHS.login, { replace: true })
      toast('Conta excluída', { kind: 'success' })
    })
  }, [search, setSearch, navigate, client])

  return (
    <Block tone="danger" title="Zona de perigo" description="Ações que encerram o acesso à conta.">
      <div className="flex flex-wrap gap-2">
        <Button variant="ghost" onClick={() => void signOut()} className="h-10 pointer-coarse:h-11">
          <LogOut size={14} aria-hidden="true" />
          Sair
        </Button>
        <Button
          variant="danger"
          onClick={() => {
            setOpen(true)
          }}
          className="h-10 pointer-coarse:h-11"
        >
          Excluir conta
        </Button>
      </div>
      <DeleteDialog
        key={String(open)}
        open={open}
        email={email}
        withPassword={hasPassword(accounts.data)}
        onClose={() => {
          setOpen(false)
        }}
      />
    </Block>
  )
}
