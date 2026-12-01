import { useState } from 'react'
import type { ProjectSummary } from '@/shared/api/contract'
import { MoveDialogHost } from './MoveToProjectDialog'
import { ProjectDialog } from './ProjectDialog'
import { useProjectUi } from './projectUiStore'

interface ProjectDialogsProps {
  onCreated?: (project: ProjectSummary) => void
}

export function ProjectDialogs({ onCreated }: ProjectDialogsProps) {
  const request = useProjectUi((state) => state.newProject)
  const close = useProjectUi((state) => state.closeNewProject)
  const [shown, setShown] = useState(request)
  if (request !== null && request !== shown) setShown(request)
  return (
    <>
      <MoveDialogHost />
      <ProjectDialog
        open={request !== null}
        initialName={shown?.name ?? ''}
        moveIds={shown?.moveIds ?? null}
        onClose={close}
        onCreated={(project, moved) => {
          close()
          if (!moved) onCreated?.(project)
        }}
      />
    </>
  )
}
