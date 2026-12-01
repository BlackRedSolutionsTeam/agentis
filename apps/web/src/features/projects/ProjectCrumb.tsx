import { useQuery } from '@tanstack/react-query'
import { AnimatePresence, motion } from 'motion/react'
import { FolderInput } from 'lucide-react'
import { useNavigate } from 'react-router'
import { workflowListQuery } from '@/shared/api/workflowList'
import { DURATION, EASE } from '@/shared/motion'
import { IconButton } from '@/shared/ui/Button'
import { ProjectDot } from './ProjectBits'
import { effectiveProjectId, NO_PROJECT_LABEL, projectFilterPath } from './projectParams'
import { useProjectUi } from './projectUiStore'
import { useProjectList } from './useProjects'

export function ProjectCrumb({ workflowId }: { workflowId: string }) {
  const navigate = useNavigate()
  const workflows = useQuery(workflowListQuery)
  const projects = useProjectList()
  const openMove = useProjectUi((state) => state.openMove)
  const workflow = workflows.data?.find((item) => item.id === workflowId)
  const items = projects.data?.items
  const ready = workflow !== undefined && items !== undefined
  const projectId = ready
    ? effectiveProjectId(workflow, new Set(items.map((item) => item.id)))
    : null
  const project = projectId === null ? undefined : items?.find((item) => item.id === projectId)
  const name = project?.name ?? NO_PROJECT_LABEL

  return (
    <AnimatePresence initial={false}>
      {ready && (
        <motion.div
          key="crumb"
          initial={{ opacity: 0, x: -4 }}
          animate={{
            opacity: 1,
            x: 0,
            transition: { duration: DURATION.base, ease: EASE.standard },
          }}
          exit={{ opacity: 0, transition: { duration: DURATION.fast, ease: EASE.exit } }}
          className="flex min-w-0 shrink items-center gap-0.5"
        >
          <button
            type="button"
            title={`Voltar ao painel em ${name}`}
            aria-label={`Projeto ${name}: voltar ao painel filtrado`}
            onClick={() => {
              void navigate(projectFilterPath(project?.id ?? null))
            }}
            className="text-text-2 hover:text-text hover:bg-surface-3 flex h-8 max-w-[min(200px,22vw)] min-w-0 items-center gap-1.5 rounded-md px-2 text-[13px] transition-colors duration-(--dur-fast) ease-(--ease) pointer-coarse:h-11"
          >
            <ProjectDot color={project?.color ?? null} />
            <span className="hidden truncate sm:inline">{name}</span>
          </button>
          <IconButton
            label="Mover para projeto…"
            icon={<FolderInput size={14} aria-hidden="true" />}
            onClick={() => {
              openMove([workflowId])
            }}
            className="text-text-3 hidden size-7 md:inline-flex"
          />
          <span className="text-text-3 px-0.5 select-none" aria-hidden="true">
            /
          </span>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
