import { useState, type FormEvent } from 'react'
import { LIMITS, nextColor, type AgentColor } from '@agentis/core'
import type { ProjectSummary } from '@/shared/api/contract'
import { errorMessage } from '@/shared/api/http'
import { Button } from '@/shared/ui/Button'
import { cn } from '@/shared/ui/cn'
import { CONTROL_CLASS, FieldShell } from '@/shared/ui/Field'
import { Modal } from '@/shared/ui/Modal'
import { Spinner } from '@/shared/ui/Spinner'
import { ProjectSwatches } from './ProjectBits'
import { nameTaken } from './projectParams'
import { useProjectActions, useProjectList } from './useProjects'

interface ProjectDialogProps {
  open: boolean
  initialName: string
  moveIds: readonly string[] | null
  onClose: () => void
  onCreated: (project: ProjectSummary, moved: boolean) => void
}

export function ProjectDialog({ open, ...rest }: ProjectDialogProps) {
  return (
    <Modal
      open={open}
      onClose={rest.onClose}
      title={rest.moveIds === null ? 'Novo projeto' : 'Novo projeto e mover'}
      className="max-w-[420px]"
      sheetOnMobile
    >
      <ProjectForm {...rest} />
    </Modal>
  )
}

function ProjectForm({
  initialName,
  moveIds,
  onClose,
  onCreated,
}: Omit<ProjectDialogProps, 'open'>) {
  const projects = useProjectList()
  const actions = useProjectActions()
  const items = projects.data?.items ?? []
  const [name, setName] = useState(initialName)
  const [color, setColor] = useState<AgentColor>(() => nextColor(items.map((item) => item.color)))
  const [problem, setProblem] = useState<string | null>(null)
  const busy = actions.create.isPending

  async function submit(event: FormEvent): Promise<void> {
    event.preventDefault()
    const trimmed = name.trim()
    if (trimmed === '' || trimmed.length > LIMITS.name) {
      setProblem(trimmed === '' ? 'Informe um nome.' : `Use até ${LIMITS.name} caracteres.`)
      return
    }
    if (nameTaken(items, trimmed)) {
      setProblem('Já existe um projeto com esse nome.')
      return
    }
    setProblem(null)
    try {
      const project = await actions.create.mutateAsync({ name: trimmed, color })
      if (moveIds !== null && moveIds.length > 0) {
        actions.move.mutate({ ids: moveIds, projectId: project.id })
      }
      onCreated(project, moveIds !== null && moveIds.length > 0)
    } catch (cause) {
      setProblem(errorMessage(cause, 'Não foi possível criar o projeto.'))
    }
  }

  const count = moveIds?.length ?? 0

  return (
    <form
      noValidate
      onSubmit={(event) => void submit(event)}
      className="flex flex-col gap-4 px-6 pt-3 pb-5"
    >
      <FieldShell label="Nome" htmlFor="new-project-name" error={problem}>
        <input
          id="new-project-name"
          data-autofocus
          value={name}
          maxLength={LIMITS.name + 20}
          autoComplete="off"
          placeholder="Ex.: Cliente Acme"
          aria-invalid={problem !== null}
          onChange={(event) => {
            setName(event.target.value)
            setProblem(null)
          }}
          className={cn(CONTROL_CLASS, 'h-10 text-base md:text-[13px]')}
        />
      </FieldShell>
      <div className="flex flex-col gap-1.5">
        <span className="text-text-2 text-xs font-medium">Cor</span>
        <ProjectSwatches value={color} onChange={setColor} label="Cor do projeto" />
      </div>
      {count > 0 && (
        <p className="text-text-2 text-xs">
          {count === 1
            ? 'O workflow escolhido vai para o projeto novo.'
            : `Os ${count} workflows escolhidos vão para o projeto novo.`}
        </p>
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
          variant="primary"
          disabled={busy}
          className="h-10 pointer-coarse:h-11"
        >
          {busy && <Spinner size={14} />}
          {count > 0 ? 'Criar e mover' : 'Criar projeto'}
        </Button>
      </div>
    </form>
  )
}
