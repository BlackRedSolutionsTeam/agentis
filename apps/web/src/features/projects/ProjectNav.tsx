import { AnimatePresence, motion } from 'motion/react'
import { ChevronDown, FolderPlus, Plus } from 'lucide-react'
import type { KeyboardEvent, ReactNode } from 'react'
import type { ProjectSummary } from '@/shared/api/contract'
import { errorMessage } from '@/shared/api/http'
import { DURATION, EASE, SPRING, useEffectsLevel, variants } from '@/shared/motion'
import { Button } from '@/shared/ui/Button'
import { cn } from '@/shared/ui/cn'
import { Skeleton } from '@/shared/ui/Skeleton'
import { Spinner } from '@/shared/ui/Spinner'
import { Tooltip } from '@/shared/ui/Tooltip'
import { AnimatedCount, ProjectDot, ProjectRenameInput } from './ProjectBits'
import { ProjectMenu } from './ProjectMenu'
import {
  NO_PROJECT_LABEL,
  NONE_FILTER,
  reorderProjects,
  sameFilter,
  type ProjectFilter,
} from './projectParams'
import { endDrag, startProjectDrag, useProjectUi } from './projectUiStore'
import { useDropZone, type DropZone } from './useDropZone'
import { useProjectActions, useProjectList } from './useProjects'

interface NavProps {
  filter: ProjectFilter | null
  readOnly: boolean
  onSelect: (filter: ProjectFilter) => void
}

interface ProjectNavProps extends NavProps {
  rail: boolean
}

const reveal = {
  hidden: { opacity: 0, height: 0 },
  visible: {
    opacity: 1,
    height: 'auto',
    transition: { duration: DURATION.base, ease: EASE.standard },
  },
  exit: { opacity: 0, height: 0, transition: { duration: DURATION.fast, ease: EASE.exit } },
}

export function ProjectNav({ rail, ...props }: ProjectNavProps) {
  return rail ? <NavRail {...props} /> : <NavPanel {...props} />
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
          'relative flex h-9 w-full items-center gap-3 rounded-lg px-3 text-left text-[13px] transition duration-(--dur-fast) ease-(--ease) pointer-coarse:h-11',
          active ? 'text-text' : 'text-text-2 hover:text-text hover:bg-surface-2',
          zoneClass(zone),
        )}
      >
        {active && (
          <motion.span
            layoutId="nav-ind"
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

function NoneRow({ filter, count, readOnly, onSelect }: NavProps & { count: number }) {
  const zone = useDropZone({ moveTo: null, disabled: readOnly })
  return (
    <StaticRow
      active={filter?.kind === 'none'}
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
              layoutId="nav-ind"
              transition={SPRING.soft}
              className="bg-surface-3 absolute inset-0 rounded-lg"
            />
          )}
          {renaming ? (
            <span className="relative flex min-w-0 flex-1 items-center gap-3 px-3">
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
              className="relative flex h-full min-w-0 flex-1 items-center gap-3 rounded-lg pl-3 text-left text-[13px] focus-visible:outline-2 focus-visible:outline-focus"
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
    <div className="flex flex-col gap-1.5 px-3 py-1" aria-hidden="true">
      {[0, 1, 2].map((index) => (
        <Skeleton key={index} className="h-6 w-full" />
      ))}
    </div>
  )
}

function isProject(filter: ProjectFilter | null, id: string): boolean {
  return filter !== null && sameFilter(filter, { kind: 'project', id })
}

function NavPanel(props: NavProps) {
  const { filter, readOnly, onSelect } = props
  const reduced = useEffectsLevel() === 'reduced'
  const list = useProjectList()
  const openNewProject = useProjectUi((state) => state.openNewProject)
  const collapsed = useProjectUi((state) => state.sidebarCollapsed)
  const setCollapsed = useProjectUi((state) => state.setSidebarCollapsed)
  const projects = list.data?.items ?? []

  return (
    <section aria-label="Projetos" className="flex min-h-0 flex-1 flex-col gap-1">
      <button
        type="button"
        aria-expanded={!collapsed}
        onClick={() => {
          setCollapsed(!collapsed)
        }}
        className="text-text-3 hover:text-text-2 flex h-8 items-center gap-1.5 self-start rounded-md px-3 text-xs font-medium transition-colors duration-(--dur-fast) ease-(--ease) focus-visible:outline-2 focus-visible:outline-focus"
      >
        Projetos
        <motion.span
          initial={false}
          animate={{ rotate: collapsed ? -90 : 0 }}
          transition={reduced ? { duration: 0 } : SPRING.snappy}
          className="grid place-items-center"
        >
          <ChevronDown size={13} aria-hidden="true" />
        </motion.span>
      </button>
      <AnimatePresence initial={false}>
        {!collapsed && (
          <motion.div
            key="projects"
            variants={reduced ? variants.reducedFade : reveal}
            initial="hidden"
            animate="visible"
            exit="exit"
            className="flex min-h-0 flex-col gap-0.5 overflow-hidden"
          >
            <div className="min-h-0 overflow-y-auto">
              {list.isPending ? (
                <SidebarSkeleton />
              ) : list.isError ? (
                <div role="alert" className="text-text-2 flex flex-col gap-2 px-3 py-2 text-xs">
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
                        active={isProject(filter, project.id)}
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
                    className="text-text-3 px-3 py-2 text-xs"
                  >
                    Separe seus workflows por cliente ou tema criando o primeiro projeto.
                  </motion.p>
                )}
              </AnimatePresence>
            </div>
            <NoneRow {...props} count={list.data?.unassignedCount ?? 0} />
            <button
              type="button"
              disabled={readOnly}
              onClick={() => {
                openNewProject()
              }}
              className="text-text-2 hover:text-text hover:bg-surface-2 flex h-9 items-center gap-3 rounded-lg px-3 text-[13px] transition duration-(--dur-fast) ease-(--ease) disabled:pointer-events-none disabled:opacity-50 pointer-coarse:h-11"
            >
              <span className="grid size-4 place-items-center">
                <Plus size={15} aria-hidden="true" />
              </span>
              Novo projeto
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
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
          'grid size-10 shrink-0 place-items-center rounded-lg transition duration-(--dur-fast) ease-(--ease) hover:bg-surface-2',
          active && 'bg-surface-3',
          zoneClass(zone),
        )}
      >
        <ProjectDot color={project.color} className="size-3" />
      </button>
    </Tooltip>
  )
}

function NavRail({ filter, readOnly, onSelect }: NavProps) {
  const list = useProjectList()
  const openNewProject = useProjectUi((state) => state.openNewProject)
  return (
    <section
      aria-label="Projetos"
      className="border-border flex min-h-0 flex-1 flex-col items-center gap-1 border-t pt-3"
    >
      <div className="flex min-h-0 flex-col items-center gap-1 overflow-y-auto">
        {(list.data?.items ?? []).map((project) => (
          <RailDot
            key={project.id}
            project={project}
            readOnly={readOnly}
            active={isProject(filter, project.id)}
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
          aria-current={filter?.kind === 'none' ? 'page' : undefined}
          onClick={() => {
            onSelect(NONE_FILTER)
          }}
          className={cn(
            'grid size-10 place-items-center rounded-lg transition-colors duration-(--dur-fast) hover:bg-surface-2',
            filter?.kind === 'none' && 'bg-surface-3',
          )}
        >
          <ProjectDot color={null} className="size-3" />
        </button>
      </Tooltip>
      <Tooltip label="Novo projeto" side="bottom">
        <button
          type="button"
          aria-label="Novo projeto"
          disabled={readOnly}
          onClick={() => {
            openNewProject()
          }}
          className="text-text-2 hover:text-text grid size-10 place-items-center rounded-lg transition-colors duration-(--dur-fast) hover:bg-surface-2 disabled:opacity-50"
        >
          <FolderPlus size={16} aria-hidden="true" />
        </button>
      </Tooltip>
    </section>
  )
}
