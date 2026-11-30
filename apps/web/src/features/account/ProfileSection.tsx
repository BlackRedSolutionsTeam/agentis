import { BadgeCheck } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { authClient, TextField, useField, validateName } from '@/features/auth'
import { Avatar } from '@/shared/ui/Avatar'
import { Button } from '@/shared/ui/Button'
import { toast } from '@/shared/ui/toastStore'
import { Block } from './Block'
import { SaveButton } from './SaveButton'

export function ProfileSection() {
  const session = authClient.useSession()
  const user = session.data?.user
  const name = useField(user?.name ?? '', validateName)
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState(false)
  const [resending, setResending] = useState(false)
  if (user === undefined) return null
  const dirty = name.value.trim() !== user.name

  async function submit(event: FormEvent): Promise<void> {
    event.preventDefault()
    if (busy || !name.check()) return
    setBusy(true)
    setSaved(false)
    const result = await authClient.updateUser({ name: name.value.trim() })
    setBusy(false)
    if (result.error !== null) {
      toast('Não foi possível salvar o nome.', { kind: 'error' })
      return
    }
    await session.refetch()
    setSaved(true)
  }

  async function resend(): Promise<void> {
    if (user === undefined) return
    setResending(true)
    const result = await authClient.sendVerificationEmail({
      email: user.email,
      callbackURL: '/app',
    })
    setResending(false)
    if (result.error !== null) toast('Não foi possível reenviar agora.', { kind: 'error' })
    else toast('Enviamos um novo link de confirmação.', { kind: 'success' })
  }

  return (
    <form
      noValidate
      onSubmit={(event) => {
        void submit(event)
      }}
    >
      <Block
        title="Perfil"
        description="Como você aparece no Agentis."
        footer={<SaveButton busy={busy} dirty={dirty} saved={saved} />}
      >
        <div className="flex items-center gap-4">
          <Avatar name={user.name} email={user.email} image={user.image ?? null} size={72} />
          <p className="text-text-3 text-xs">
            A foto vem da conta Google ou GitHub ligada. Sem ela, usamos suas iniciais.
          </p>
        </div>
        <TextField
          id="profile-name"
          label="Nome"
          field={name}
          type="text"
          autoComplete="name"
          autoCapitalize="words"
          maxLength={80}
        />
        <div className="flex flex-col gap-1.5">
          <span className="text-text-2 text-xs font-medium">E-mail</span>
          <div className="bg-surface-2 border-border flex min-h-10 flex-wrap items-center gap-2 rounded-md border px-2.5 text-[13px]">
            <span className="min-w-0 flex-1 truncate">{user.email}</span>
            {user.emailVerified ? (
              <span className="text-ok flex items-center gap-1 text-xs">
                <BadgeCheck size={14} aria-hidden="true" />
                Verificado
              </span>
            ) : (
              <Button
                variant="ghost"
                disabled={resending}
                onClick={() => void resend()}
                className="h-8"
              >
                Reenviar verificação
              </Button>
            )}
          </div>
        </div>
      </Block>
    </form>
  )
}
