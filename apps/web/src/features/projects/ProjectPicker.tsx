import { Check, ChevronDown, FolderPlus, LayoutGrid } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { cn } from '@/shared/ui/cn'
import { Modal } from '@/shared/ui/Modal'
import { Popover } from '@/shared/ui/Popover'
import { Skeleton } from '@/shared/ui/Skeleton'
import { useMediaQuery } from '@/shared/ui/useMediaQuery'
import { ProjectDot } from './ProjectBits'
import {
  ALL_FILTER,
  ALL_LABEL,
  NO_PROJECT_LABEL,
  NONE_FILTER,
  sameFilter,
  type ProjectFilter,
} from './projectParams'
import { useProjectUi } from './projectUiStore'
import { useProjectList } from './useProjects'

interface ProjectPickerProps {
  filter: ProjectFilter
  total: number
  readOnly: boolean
  onSelect: (filter: ProjectFilter) => void
  mode?: 'filter' | 'destination'
}

const OPTION =
  'flex h-10 w-full items-center gap-2.5 rounded-md px-2.5 text-left text-[13px] transition-colors duration-(--dur-fast) ease-(--ease) hover:bg-surface-3 focus-visible:bg-surface-3 pointer-coarse:h-11 disabled:opacity-50'

export function ProjectPicker({
  filter,
  total,
  readOnly,
  onSelect,
  mode = 'filter',
}: ProjectPickerProps) {
  const destination = mode === 'destination'
  const [open, setOpen] = useState(false)
  const narrow = useMediaQuery('(max-width: 639px)')
  const list = useProjectList()
  const openNewProject = useProjectUi((state) => state.openNewProject)
  const projects = list.data?.items ?? []
  const current =
    filter.kind === 'project' ? projects.find((project) => project.id === filter.id) : undefined
  const label =
    filter.kind === 'all'
      ? ALL_LABEL
      : filter.kind === 'none'
        ? NO_PROJECT_LABEL
        : (current?.name ?? '…')

  function pick(next: ProjectFilter): void {
    setOpen(false)
    onSelect(next)
  }

  function option(
    key: string,
    icon: ReactNode,
    text: string,
    count: number,
    target: ProjectFilter,
  ) {
    const selected = sameFilter(filter, target)
    return (
      <button
        key={key}
        type="button"
        role="option"
        aria-selected={selected}
        onClick={() => {
          pick(target)
        }}
        className={cn(OPTION, selected && 'text-agent')}
      >
        <span className="grid size-4 place-items-center">{icon}</span>
        <span className="min-w-0 flex-1 truncate">{text}</span>
        <span className="text-text-3 tabular text-xs">{count}</span>
        {selected && <Check size={14} aria-hidden="true" />}
      </button>
    )
  }

  const body = (
    <div
      role="listbox"
      aria-label={destination ? 'Projeto de destino' : 'Filtrar por projeto'}
      className="flex flex-col gap-0.5"
    >
      {!destination &&
        option('all', <LayoutGrid size={15} aria-hidden="true" />, ALL_LABEL, total, ALL_FILTER)}
      {list.isPending ? (
        <Skeleton className="mx-2.5 my-1 h-6" />
      ) : (
        projects.map((project) =>
          option(
            project.id,
            <ProjectDot color={project.color} />,
            project.name,
            project.workflowCount,
            {
              kind: 'project',
              id: project.id,
            },
          ),
        )
      )}
      {option(
        'none',
        <ProjectDot color={null} />,
        NO_PROJECT_LABEL,
        list.data?.unassignedCount ?? 0,
        NONE_FILTER,
      )}
      {!destination && (
        <>
          <div className="bg-border my-1 h-px" role="separator" />
          <button
            type="button"
            disabled={readOnly}
            onClick={() => {
              setOpen(false)
              openNewProject()
            }}
            className={cn(OPTION, 'text-agent')}
          >
            <FolderPlus size={15} aria-hidden="true" />
            Novo projeto
          </button>
        </>
      )}
    </div>
  )

  const trigger = (
    <button
      type="button"
      aria-haspopup="listbox"
      aria-expanded={open}
      aria-label={`${destination ? 'Projeto de destino' : 'Projeto'}: ${label}`}
      onClick={() => {
        setOpen((value) => !value)
      }}
      className="bg-surface-2 border-border hover:border-border-strong flex h-11 max-w-full min-w-0 items-center gap-2 rounded-lg border px-3 text-[13px] transition-colors duration-(--dur-fast) md:h-10"
    >
      {filter.kind === 'all' ? (
        <LayoutGrid size={14} className="text-text-3 shrink-0" aria-hidden="true" />
      ) : (
        <ProjectDot color={filter.kind === 'none' ? null : (current?.color ?? null)} />
      )}
      <span className="min-w-0 truncate">{label}</span>
      <ChevronDown size={14} className="text-text-3 shrink-0" aria-hidden="true" />
    </button>
  )

  if (narrow) {
    return (
      <>
        {trigger}
        <Modal
          open={open}
          onClose={() => {
            setOpen(false)
          }}
          title={destination ? 'Projeto de destino' : 'Projetos'}
          sheetOnMobile
        >
          <div className="max-h-[60dvh] overflow-y-auto px-4 pt-2 pb-4">{body}</div>
        </Modal>
      </>
    )
  }

  return (
    <Popover
      open={open}
      onOpenChange={setOpen}
      align="start"
      portal={!destination}
      panelLabel={destination ? 'Projeto de destino' : 'Projetos'}
      className="max-h-[60dvh] w-64 overflow-y-auto"
      trigger={trigger}
    >
      {body}
    </Popover>
  )
}
