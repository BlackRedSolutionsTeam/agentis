import { Eye, PencilLine } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { FormAlert } from '@/features/auth'
import { TOKEN_VALIDITIES, type TokenScope, type TokenValidity } from '@/shared/api/contract'
import { CONTROL_CLASS, FieldShell } from '@/shared/ui/Field'
import { Segmented } from '@/shared/ui/Segmented'
import { Spinner } from '@/shared/ui/Spinner'
import { Button } from '@/shared/ui/Button'
import { cn } from '@/shared/ui/cn'
import type { NewTokenInput } from '@/shared/api/mcpTokensApi'
import { TOKEN_NAME_MAX, validateTokenName } from './tokenRules'
import { validityLabel } from './tokenStatus'

const SCOPE_HELP: Record<TokenScope, string> = {
  write: 'Leitura e escrita: a IA pode criar e alterar workflows.',
  read: 'Só leitura: a IA lê e analisa, nunca altera.',
}

interface TokenCreateFormProps {
  busy: boolean
  error: string | null
  onCreate: (input: NewTokenInput) => void
}

export function TokenCreateForm({ busy, error, onCreate }: TokenCreateFormProps) {
  const [name, setName] = useState('')
  const [problem, setProblem] = useState<string | null>(null)
  const [scope, setScope] = useState<TokenScope>('write')
  const [days, setDays] = useState<TokenValidity>(30)

  function submit(event: FormEvent): void {
    event.preventDefault()
    if (busy) return
    const message = validateTokenName(name)
    setProblem(message)
    if (message !== null) {
      document.getElementById('token-name')?.focus()
      return
    }
    onCreate({ name: name.trim(), scope, expiresInDays: days })
  }

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-4">
      <FormAlert message={error} />
      <FieldShell label="Nome" htmlFor="token-name" error={problem}>
        <input
          id="token-name"
          value={name}
          maxLength={TOKEN_NAME_MAX + 20}
          placeholder="Claude Code no notebook"
          autoComplete="off"
          aria-invalid={problem !== null}
          onChange={(event) => {
            setName(event.target.value)
            if (problem !== null) setProblem(validateTokenName(event.target.value))
          }}
          className={cn(CONTROL_CLASS, 'h-10 text-base md:text-[13px]')}
        />
      </FieldShell>
      <div className="flex flex-col gap-1.5">
        <span className="text-text-2 text-xs font-medium">Acesso</span>
        <Segmented
          label="Acesso do token"
          value={scope}
          onChange={setScope}
          options={[
            {
              value: 'write',
              label: 'Leitura e escrita',
              icon: <PencilLine size={14} aria-hidden="true" />,
            },
            { value: 'read', label: 'Só leitura', icon: <Eye size={14} aria-hidden="true" /> },
          ]}
        />
        <p className="text-text-3 text-xs" aria-live="polite">
          {SCOPE_HELP[scope]}
        </p>
      </div>
      <FieldShell label="Validade" htmlFor="token-days">
        <select
          id="token-days"
          value={days}
          onChange={(event) => {
            const chosen = TOKEN_VALIDITIES.find((option) => String(option) === event.target.value)
            if (chosen !== undefined) setDays(chosen)
          }}
          className={cn(CONTROL_CLASS, 'h-10 text-base md:text-[13px]')}
        >
          {TOKEN_VALIDITIES.map((option) => (
            <option key={option} value={option}>
              {validityLabel(option)}
            </option>
          ))}
        </select>
      </FieldShell>
      <div className="flex justify-end">
        <Button
          type="submit"
          variant="primary"
          disabled={busy}
          className="h-10 pointer-coarse:h-11"
        >
          {busy && <Spinner size={14} />}
          Criar token
        </Button>
      </div>
    </form>
  )
}
