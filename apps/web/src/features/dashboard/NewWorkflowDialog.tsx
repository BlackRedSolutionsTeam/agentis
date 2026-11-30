import { FilePlus2, Sparkles } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { LIMITS } from '@agentis/core'
import type { Thumbnail } from '@/shared/api/contract'
import { Button } from '@/shared/ui/Button'
import { cn } from '@/shared/ui/cn'
import { CONTROL_CLASS, FieldShell } from '@/shared/ui/Field'
import { Modal } from '@/shared/ui/Modal'
import { Spinner } from '@/shared/ui/Spinner'
import { GraphThumb } from '@/shared/ui/GraphThumb'

const EXAMPLE_THUMB: Thumbnail = {
  nodes: [
    { x: 80, y: 460, kind: 'agent' },
    { x: 400, y: 220, kind: 'agent' },
    { x: 400, y: 700, kind: 'agent' },
    { x: 780, y: 80, kind: 'skill' },
    { x: 780, y: 330, kind: 'skill' },
    { x: 780, y: 780, kind: 'skill' },
  ],
  edges: [
    { from: 0, to: 1, kind: 'delegation' },
    { from: 0, to: 2, kind: 'delegation' },
    { from: 1, to: 3, kind: 'skill' },
    { from: 1, to: 4, kind: 'skill' },
    { from: 2, to: 5, kind: 'skill' },
  ],
}

export const DEFAULT_NEW_NAME = 'Novo workflow'

export interface NewWorkflowInput {
  name: string
  example: boolean
}

interface NewWorkflowDialogProps {
  open: boolean
  busy: boolean
  error: string | null
  onClose: () => void
  onCreate: (input: NewWorkflowInput) => void
}

interface ChoiceProps {
  selected: boolean
  title: string
  description: string
  icon: React.ReactNode
  onSelect: () => void
  children?: React.ReactNode
}

function Choice({ selected, title, description, icon, onSelect, children }: ChoiceProps) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onSelect}
      className={cn(
        'flex min-h-20 flex-1 flex-col gap-2 rounded-lg border p-3 text-left transition duration-(--dur-fast) ease-(--ease) active:scale-[.99]',
        selected
          ? 'border-agent/60 bg-agent/10'
          : 'border-border bg-surface-2 hover:border-border-strong',
      )}
    >
      <span className="flex items-center gap-2 text-[13px] font-semibold">
        <span className="text-agent">{icon}</span>
        {title}
        <span
          aria-hidden="true"
          className={cn(
            'ml-auto size-3.5 rounded-full border transition-colors duration-(--dur-fast)',
            selected ? 'border-agent bg-agent' : 'border-border-strong',
          )}
        />
      </span>
      {children}
      <span className="text-text-2 text-xs">{description}</span>
    </button>
  )
}

export function NewWorkflowDialog({
  open,
  busy,
  error,
  onClose,
  onCreate,
}: NewWorkflowDialogProps) {
  const [name, setName] = useState(DEFAULT_NEW_NAME)
  const [example, setExample] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)

  function submit(event: FormEvent): void {
    event.preventDefault()
    const trimmed = name.trim()
    if (trimmed === '' || trimmed.length > LIMITS.name) {
      setProblem(trimmed === '' ? 'Informe um nome.' : `Use até ${LIMITS.name} caracteres.`)
      return
    }
    setProblem(null)
    onCreate({ name: trimmed, example })
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Novo workflow"
      className="max-w-[440px]"
      sheetOnMobile
      dismissible={!busy}
    >
      <form noValidate onSubmit={submit} className="flex flex-col gap-4 px-6 pt-3 pb-5">
        <FieldShell label="Nome" htmlFor="new-workflow-name" error={problem ?? error}>
          <input
            id="new-workflow-name"
            data-autofocus
            value={name}
            maxLength={LIMITS.name + 20}
            autoComplete="off"
            aria-invalid={problem !== null}
            onFocus={(event) => {
              event.currentTarget.select()
            }}
            onChange={(event) => {
              setName(event.target.value)
              setProblem(null)
            }}
            className={cn(CONTROL_CLASS, 'h-10 text-base md:text-[13px]')}
          />
        </FieldShell>
        <div
          role="radiogroup"
          aria-label="Ponto de partida"
          className="flex flex-col gap-2 sm:flex-row"
        >
          <Choice
            selected={!example}
            title="Em branco"
            description="Comece do zero no canvas."
            icon={<FilePlus2 size={15} aria-hidden="true" />}
            onSelect={() => {
              setExample(false)
            }}
          />
          <Choice
            selected={example}
            title="Time de exemplo"
            description="Um orquestrador, sub-agentes em cadeia e skills para editar."
            icon={<Sparkles size={15} aria-hidden="true" />}
            onSelect={() => {
              setExample(true)
            }}
          >
            <GraphThumb thumbnail={EXAMPLE_THUMB} className="bg-surface-1 h-16 w-full rounded-md" />
          </Choice>
        </div>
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
            variant="primary"
            disabled={busy}
            className="h-10 pointer-coarse:h-11"
          >
            {busy && <Spinner size={14} />}
            Criar
          </Button>
        </div>
      </form>
    </Modal>
  )
}
