import { AnimatePresence, motion } from 'motion/react'
import { FolderPlus, LayoutGrid, PanelLeftClose, PanelLeftOpen, Plus } from 'lucide-react'
import type { KeyboardEvent, ReactNode } from 'react'
import type { ProjectSummary } from '@/shared/api/contract'
import { errorMessage } from '@/shared/api/http'
import { DURATION, EASE, SPRING, useEffectsLevel, variants } from '@/shared/motion'
import { Button, IconButton } from '@/shared/ui/Button'
import { cn } from '@/shared/ui/cn'
import { Skeleton } from '@/shared/ui/Skeleton'
import { Spinner } from '@/shared/ui/Spinner'
import { Tooltip } from '@/shared/ui/Tooltip'
import { AnimatedCount, ProjectDot, ProjectRenameInput } from './ProjectBits'
import { ProjectMenu } from './ProjectMenu'
import {
  ALL_FILTER,
  ALL_LABEL,
  NO_PROJECT_LABEL,
  NONE_FILTER,
  reorderProjects,
  sameFilter,
  type ProjectFilter,
} from './projectParams'
import { endDrag, startProjectDrag, useProjectUi } from './projectUiStore'
import { useDropZone, type DropZone } from './useDropZone'
import { useProjectActions, useProjectList } from './useProjects'

const PROJECT_SIDEBAR_WIDTH = { open: 248, rail: 56 } as const

interface ProjectSidebarProps {
  filter: ProjectFilter
  total: number
  readOnly: boolean
  onSelect: (filter: ProjectFilter) => void
}

const swap = {
  initial: { opacity: 0 },
  animate: { opacity: 1, transition: { duration: DURATION.base, ease: EASE.standard } },
  exit: { opacity: 0, transition: { duration: DURATION.fast, ease: EASE.exit } },
}

export function ProjectSidebar(props: ProjectSidebarProps) {
  const reduced = useEffectsLevel() === 'reduced'
  const collapsed = useProjectUi((state) => state.sidebarCollapsed)
  const setCollapsed = useProjectUi((state) => state.setSidebarCollapsed)

  return (
    <motion.aside
      aria-label="Projetos"
      initial={false}
      animate={{ width: collapsed ? PROJECT_SIDEBAR_WIDTH.rail : PROJECT_SIDEBAR_WIDTH.open }}
      transition={reduced ? { duration: 0 } : SPRING.panel}
      className="bg-surface-1/70 border-border sticky top-0 z-10 flex h-dvh shrink-0 flex-col overflow-hidden border-r"
    >
      <AnimatePresence mode="wait" initial={false}>
        {collapsed ? (
          <SidebarRail
            key="rail"
            {...props}
            onExpand={() => {
              setCollapsed(false)
            }}
          />
        ) : (
          <SidebarPanel
            key="panel"
            {...props}
            onCollapse={() => {
              setCollapsed(true)
            }}
          />
        )}
      </AnimatePresence>
    </motion.aside>
  )
}

function DropLabel({ zone }: { zone: DropZone }) {
  return (
    <AnimatePresence>
      {zone.state === 'move' && (
        <motion.span
          key="drop"
          initial={{ opacity: 0, y: 4 }}
          animate={{
            opacity: 1,
            y: 0,
            transition: { duration: DURATION.fast, ease: EASE.standard },
          }}
          exit={{ opacity: 0, transition: { duration: DURATION.fast, ease: EASE.exit } }}
          className="bg-agent text-on-accent pointer-events-none absolute -top-2 right-2 z-10 rounded-full px-2 py-0.5 text-[10px] font-semibold whitespace-nowrap"
        >
          Soltar para mover
        </motion.span>
      )}
    </AnimatePresence>
  )
}

function zoneClass(zone: DropZone): string {
  if (zone.state === 'move') return 'ring-agent bg-agent/10 ring-2 scale-[1.02]'
  if (zone.candidate === 'move') return 'ring-agent/40 ring-1'
  return ''
}

function InsertLine({ zone }: { zone: DropZone }) {
  if (zone.state !== 'before' && zone.state !== 'after') return null
  return (
    <span
      aria-hidden="true"
      className={cn(
        'bg-agent pointer-events-none absolute inset-x-2 z-10 h-0.5 rounded-full',
        zone.state === 'before' ? '-top-px' : '-bottom-px',
      )}
    />
  )
}

interface RowProps {
  active: boolean
  label: string
  count: number
  icon: ReactNode
  zone: DropZone
  onSelect: () => void
  children?: ReactNode
}

function StaticRow({ active, label, count, icon, zone, onSelect }: RowProps) {
  return (
    <div {...zone.handlers} className="relative">
      <button
        type="button"
        aria-current={active ? 'page' : undefined}
        onClick={onSelect}
        className={cn(
          'relative flex h-9 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-[13px] transition duration-(--dur-fast) ease-(--ease) pointer-coarse:h-11',
          active ? 'text-text' : 'text-text-2 hover:text-text hover:bg-surface-2',
          zoneClass(zone),
        )}
      >
        {active && (
          <motion.span
            layoutId="project-ind"
            transition={SPRING.soft}
            className="bg-surface-3 absolute inset-0 rounded-lg"
          />
        )}
        <span className="relative grid size-4 place-items-center">{icon}</span>
        <span className="relative min-w-0 flex-1 truncate">{label}</span>
        <AnimatedCount value={count} className="text-text-3 relative text-xs" />
      </button>
      <DropLabel zone={zone} />
    </div>
  )
}

function AllRow({ filter, total, onSelect }: ProjectSidebarProps) {
  const zone = useDropZone({})
  return (
    <StaticRow
      active={filter.kind === 'all'}
      label={ALL_LABEL}
      count={total}
      icon={<LayoutGrid size={15} aria-hidden="true" />}
      zone={zone}
      onSelect={() => {
        onSelect(ALL_FILTER)
      }}
    />
  )
}

function NoneRow({ filter, count, readOnly, onSelect }: ProjectSidebarProps & { count: number }) {
  const zone = useDropZone({ moveTo: null, disabled: readOnly })
  return (
    <StaticRow
      active={filter.kind === 'none'}
      label={NO_PROJECT_LABEL}
      count={count}
      icon={<ProjectDot color={null} />}
      zone={zone}
      onSelect={() => {
        onSelect(NONE_FILTER)
      }}
    />
  )
}

interface ProjectRowProps {
  project: ProjectSummary
  projects: readonly ProjectSummary[]
  active: boolean
  readOnly: boolean
  onSelect: () => void
}

function ProjectRow({ project, projects, active, readOnly, onSelect }: ProjectRowProps) {
  const reduced = useEffectsLevel() === 'reduced'
  const zone = useDropZone({ moveTo: project.id, reorder: project.id, disabled: readOnly })
  const renaming = useProjectUi(
    (state) => state.renaming?.id === project.id && state.renaming.place === 'sidebar',
  )
  const dragging = useProjectUi(
    (state) => state.drag?.kind === 'project' && state.drag.id === project.id,
  )
  const startRename = useProjectUi((state) => state.startRename)
  const stopRename = useProjectUi((state) => state.stopRename)
  const actions = useProjectActions()

  function shift(direction: -1 | 1): void {
    const index = projects.findIndex((item) => item.id === project.id)
    const beforeId =
      direction === -1 ? (projects[index - 1]?.id ?? null) : (projects[index + 2]?.id ?? null)
    if (direction === -1 && index <= 0) return
    if (direction === 1 && index >= projects.length - 1) return
    const plan = reorderProjects(projects, project.id, beforeId)
    if (plan !== null)
      actions.reorder.mutate({ id: project.id, after: plan.after, order: plan.projects })
  }

  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>): void {
    if (readOnly) return
    if (event.key === 'F2') {
      event.preventDefault()
      startRename(project.id, 'sidebar')
    } else if (event.altKey && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
      event.preventDefault()
      shift(event.key === 'ArrowUp' ? -1 : 1)
    }
  }

  return (
    <motion.li
      layout
      variants={reduced ? variants.reducedFade : variants.rowItem}
      initial="hidden"
      animate="visible"
      exit="exit"
      transition={{ layout: SPRING.soft }}
      className="relative"
    >
      <div
        {...zone.handlers}
        draggable={!readOnly && !renaming}
        onDragStart={(event) => {
          startProjectDrag(event, project.id)
        }}
        onDragEnd={endDrag}
        className={cn('group relative rounded-lg', dragging && 'opacity-50')}
      >
        <InsertLine zone={zone} />
        <div
          className={cn(
            'relative flex h-9 items-center rounded-lg transition duration-(--dur-fast) ease-(--ease) pointer-coarse:h-11',
            active ? 'text-text' : 'text-text-2 hover:text-text hover:bg-surface-2',
            zoneClass(zone),
          )}
        >
          {active && (
            <motion.span
              layoutId="project-ind"
              transition={SPRING.soft}
              className="bg-surface-3 absolute inset-0 rounded-lg"
            />
          )}
          {renaming ? (
            <span className="relative flex min-w-0 flex-1 items-center gap-2.5 px-2.5">
              <ProjectDot color={project.color} />
              <ProjectRenameInput
                name={project.name}
                onCancel={stopRename}
                onCommit={(name) => {
                  stopRename()
                  actions.update.mutate({ id: project.id, name })
                }}
              />
            </span>
          ) : (
            <button
              type="button"
              aria-current={active ? 'page' : undefined}
              aria-keyshortcuts="F2 Alt+ArrowUp Alt+ArrowDown"
              title={project.name}
              onClick={onSelect}
              onKeyDown={onKeyDown}
              onDoubleClick={() => {
                if (!readOnly) startRename(project.id, 'sidebar')
              }}
              className="relative flex h-full min-w-0 flex-1 items-center gap-2.5 rounded-lg pl-2.5 text-left text-[13px] focus-visible:outline-2 focus-visible:outline-focus"
            >
              <span className="grid size-4 place-items-center">
                <ProjectDot color={project.color} />
              </span>
              <span className="min-w-0 flex-1 truncate">{project.name}</span>
            </button>
          )}
          {!renaming && (
            <span className="relative flex items-center pr-1">
              <AnimatedCount
                value={project.workflowCount}
                className="text-text-3 px-1.5 text-xs pointer-fine:group-focus-within:hidden pointer-fine:group-hover:hidden pointer-fine:group-has-[[aria-expanded=true]]:hidden"
              />
              <ProjectMenu
                project={project}
                place="sidebar"
                readOnly={readOnly}
                className="pointer-fine:hidden pointer-fine:group-focus-within:grid pointer-fine:group-hover:grid pointer-fine:aria-expanded:grid"
              />
            </span>
          )}
        </div>
        <DropLabel zone={zone} />
      </div>
    </motion.li>
  )
}

function SidebarSkeleton() {
  return (
    <div className="flex flex-col gap-1.5 px-2.5 py-1" aria-hidden="true">
      {[0, 1, 2].map((index) => (
        <Skeleton key={index} className="h-6 w-full" />
      ))}
    </div>
  )
}

function SidebarPanel(props: ProjectSidebarProps & { onCollapse: () => void }) {
  const { filter, readOnly, onSelect, onCollapse } = props
  const list = useProjectList()
  const openNewProject = useProjectUi((state) => state.openNewProject)
  const projects = list.data?.items ?? []

  return (
    <motion.div {...swap} className="flex min-h-0 w-[248px] flex-1 flex-col gap-2 p-3">
      <div className="flex items-center justify-between gap-2 pl-2.5">
        <h2 className="text-text-3 text-[11px] font-semibold tracking-wider uppercase">Projetos</h2>
        <IconButton
          label="Recolher projetos"
          icon={<PanelLeftClose size={16} aria-hidden="true" />}
          onClick={onCollapse}
        />
      </div>
      <AllRow {...props} />
      <div className="min-h-0 flex-1 overflow-y-auto">
        {list.isPending ? (
          <SidebarSkeleton />
        ) : list.isError ? (
          <div role="alert" className="text-text-2 flex flex-col gap-2 px-2.5 py-2 text-xs">
            <p>{errorMessage(list.error, 'Não foi possível carregar os projetos.')}</p>
            <Button
              variant="secondary"
              disabled={list.isFetching}
              onClick={() => {
                void list.refetch()
              }}
              className="self-start"
            >
              {list.isFetching && <Spinner size={12} />}
              Tentar de novo
            </Button>
          </div>
        ) : (
          <ul className="flex flex-col gap-0.5 py-0.5" aria-label="Lista de projetos">
            <AnimatePresence initial={false}>
              {projects.map((project) => (
                <ProjectRow
                  key={project.id}
                  project={project}
                  projects={projects}
                  active={sameFilter(filter, { kind: 'project', id: project.id })}
                  readOnly={readOnly}
                  onSelect={() => {
                    onSelect({ kind: 'project', id: project.id })
                  }}
                />
              ))}
            </AnimatePresence>
          </ul>
        )}
        <AnimatePresence initial={false}>
          {list.isSuccess && projects.length === 0 && (
            <motion.p
              key="invite"
              variants={variants.emptyState}
              initial="hidden"
              animate="visible"
              exit="exit"
              className="text-text-3 px-2.5 py-2 text-xs"
            >
              Separe seus workflows por cliente ou tema criando o primeiro projeto.
            </motion.p>
          )}
        </AnimatePresence>
      </div>
      <NoneRow {...props} count={list.data?.unassignedCount ?? 0} />
      <Button
        variant="ghost"
        disabled={readOnly}
        onClick={() => {
          openNewProject()
        }}
        className="h-9 justify-start px-2.5 pointer-coarse:h-11"
      >
        <Plus size={15} aria-hidden="true" />
        Novo projeto
      </Button>
    </motion.div>
  )
}

function RailDot({
  project,
  active,
  readOnly,
  onSelect,
}: {
  project: ProjectSummary
  active: boolean
  readOnly: boolean
  onSelect: () => void
}) {
  const zone = useDropZone({ moveTo: project.id, disabled: readOnly })
  return (
    <Tooltip label={`${project.name} · ${project.workflowCount}`} side="bottom">
      <button
        type="button"
        {...zone.handlers}
        aria-label={`${project.name}, ${project.workflowCount} workflows`}
        aria-current={active ? 'page' : undefined}
        onClick={onSelect}
        className={cn(
          'grid size-9 shrink-0 place-items-center rounded-lg transition duration-(--dur-fast) ease-(--ease) hover:bg-surface-2',
          active && 'bg-surface-3',
          zoneClass(zone),
        )}
      >
        <ProjectDot color={project.color} className="size-3" />
      </button>
    </Tooltip>
  )
}

function SidebarRail(props: ProjectSidebarProps & { onExpand: () => void }) {
  const { filter, readOnly, onSelect, onExpand } = props
  const list = useProjectList()
  const openNewProject = useProjectUi((state) => state.openNewProject)
  return (
    <motion.div {...swap} className="flex min-h-0 flex-1 flex-col items-center gap-1.5 py-3">
      <IconButton
        label="Abrir projetos"
        icon={<PanelLeftOpen size={16} aria-hidden="true" />}
        onClick={onExpand}
      />
      <Tooltip label={ALL_LABEL} side="bottom">
        <button
          type="button"
          aria-label={ALL_LABEL}
          aria-current={filter.kind === 'all' ? 'page' : undefined}
          onClick={() => {
            onSelect(ALL_FILTER)
          }}
          className={cn(
            'text-text-2 hover:text-text grid size-9 place-items-center rounded-lg transition-colors duration-(--dur-fast) hover:bg-surface-2',
            filter.kind === 'all' && 'bg-surface-3 text-text',
          )}
        >
          <LayoutGrid size={15} aria-hidden="true" />
        </button>
      </Tooltip>
      <div className="flex min-h-0 flex-1 flex-col items-center gap-1 overflow-y-auto">
        {(list.data?.items ?? []).map((project) => (
          <RailDot
            key={project.id}
            project={project}
            readOnly={readOnly}
            active={sameFilter(filter, { kind: 'project', id: project.id })}
            onSelect={() => {
              onSelect({ kind: 'project', id: project.id })
            }}
          />
        ))}
      </div>
      <Tooltip label={NO_PROJECT_LABEL} side="bottom">
        <button
          type="button"
          aria-label={NO_PROJECT_LABEL}
          aria-current={filter.kind === 'none' ? 'page' : undefined}
          onClick={() => {
            onSelect(NONE_FILTER)
          }}
          className={cn(
            'grid size-9 place-items-center rounded-lg transition-colors duration-(--dur-fast) hover:bg-surface-2',
            filter.kind === 'none' && 'bg-surface-3',
          )}
        >
          <ProjectDot color={null} className="size-3" />
        </button>
      </Tooltip>
      <IconButton
        label="Novo projeto"
        disabled={readOnly}
        icon={<FolderPlus size={16} aria-hidden="true" />}
        onClick={() => {
          openNewProject()
        }}
      />
    </motion.div>
  )
}
