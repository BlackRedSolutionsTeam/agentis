import type { ProjectSummary } from '@/shared/api/contract'
import { confirm } from '@/shared/ui/confirmStore'
import { deletionSummary } from './projectParams'
import { useProjectActions } from './useProjects'

export function useDeleteProject() {
  const actions = useProjectActions()
  return async (project: ProjectSummary): Promise<void> => {
    const answer = await confirm({
      title: `Excluir o projeto «${project.name}»?`,
      message: deletionSummary(project.name, project.workflowCount),
      details: 'Você poderá desfazer logo em seguida.',
      confirmLabel: 'Excluir projeto',
    })
    if (answer === 'confirm') actions.remove.mutate(project)
  }
}
