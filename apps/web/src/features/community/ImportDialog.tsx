import { Download } from 'lucide-react'
import { useState } from 'react'
import { ProjectPicker, type ProjectFilter } from '@/features/projects'
import { isApiError } from '@/shared/api/http'
import { Button } from '@/shared/ui/Button'
import { Modal } from '@/shared/ui/Modal'
import { Spinner } from '@/shared/ui/Spinner'
import { useImportListing } from './useCommunity'

export interface ImportTarget {
  id: string
  name: string
}

interface ImportDialogProps {
  target: ImportTarget | null
  onClose: () => void
}

export function ImportDialog({ target, onClose }: ImportDialogProps) {
  const [shown, setShown] = useState(target)
  if (target !== null && target !== shown) setShown(target)
  return (
    <Modal
      open={target !== null}
      onClose={onClose}
      title={shown === null ? 'Importar' : `Importar «${shown.name}»`}
      className="max-w-[440px]"
      sheetOnMobile
    >
      {shown !== null && <ImportForm key={shown.id} target={shown} onClose={onClose} />}
    </Modal>
  )
}

function ImportForm({ target, onClose }: { target: ImportTarget; onClose: () => void }) {
  const [filter, setFilter] = useState<ProjectFilter>({ kind: 'none' })
  const importing = useImportListing()

  async function submit(): Promise<void> {
    try {
      await importing.mutateAsync({
        listingId: target.id,
        projectId: filter.kind === 'project' ? filter.id : null,
      })
      onClose()
    } catch (cause) {
      if (isApiError(cause, 'already_imported')) onClose()
    }
  }

  return (
    <div className="flex flex-col gap-4 px-6 pt-3 pb-5">
      <p className="text-text-2 text-[13px] leading-relaxed">
        A cópia entra nos seus workflows e recebe as atualizações do autor enquanto ele
        compartilhar. Ela abre só para leitura; para editar, desvincule.
      </p>
      <div className="flex flex-col gap-1.5">
        <span className="text-text-2 text-xs font-medium">Projeto</span>
        <ProjectPicker
          filter={filter}
          total={0}
          readOnly={false}
          mode="destination"
          onSelect={setFilter}
        />
      </div>
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="ghost" onClick={onClose} className="h-10 pointer-coarse:h-11">
          Cancelar
        </Button>
        <Button
          data-autofocus
          variant="primary"
          disabled={importing.isPending}
          onClick={() => void submit()}
          className="h-10 pointer-coarse:h-11"
        >
          {importing.isPending ? <Spinner size={14} /> : <Download size={14} aria-hidden="true" />}
          Importar
        </Button>
      </div>
    </div>
  )
}
