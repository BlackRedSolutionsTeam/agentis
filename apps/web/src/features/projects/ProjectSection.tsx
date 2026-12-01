import { AnimatePresence, motion, type Variants } from 'motion/react'
import { ChevronRight } from 'lucide-react'
import type { KeyboardEvent, ReactNode } from 'react'
import { DURATION, EASE, SPRING, useEffectsLevel, variants } from '@/shared/motion'
import { cn } from '@/shared/ui/cn'
import { AnimatedCount, ProjectDot, ProjectRenameInput } from './ProjectBits'
import { ProjectMenu } from './ProjectMenu'
import { NO_PROJECT_LABEL, type ProjectGroup } from './projectParams'
import { endDrag, startProjectDrag, useProjectUi } from './projectUiStore'
import { useDropZone } from './useDropZone'
import { useProjectActions } from './useProjects'

const body: Variants = {
  hidden: { height: 0, opacity: 0, overflow: 'hidden' },
  visible: {
    height: 'auto',
    opacity: 1,
    transition: { duration: DURATION.base, ease: EASE.standard },
    transitionEnd: { overflow: 'visible' },
  },
  exit: {
    height: 0,
    opacity: 0,
    overflow: 'hidden',
    transition: { duration: 0.16, ease: EASE.exit },
  },
}

interface ProjectSectionProps {
  group: ProjectGroup
  readOnly: boolean
  onOpen: () => void
  children: ReactNode
}

export function ProjectSection({ group, readOnly, onOpen, children }: ProjectSectionProps) {
  const reduced = useEffectsLevel() === 'reduced'
  const { project } = group
  const collapsed = useProjectUi((state) => state.collapsedSections.has(group.key))
  const toggle = useProjectUi((state) => state.toggleSection)
  const renaming = useProjectUi(
    (state) =>
      project !== null && state.renaming?.id === project.id && state.renaming.place === 'section',
  )
  const dragging = useProjectUi(
    (state) => project !== null && state.drag?.kind === 'project' && state.drag.id === project.id,
  )
  const startRename = useProjectUi((state) => state.startRename)
  const stopRename = useProjectUi((state) => state.stopRename)
  const actions = useProjectActions()
  const zone = useDropZone({
    moveTo: project?.id ?? null,
    ...(project === null ? {} : { reorder: project.id }),
    disabled: readOnly,
  })
  const name = project?.name ?? NO_PROJECT_LABEL
  const count = project?.workflowCount ?? group.items.length
  const bodyId = `section-${group.key}`

  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>): void {
    if (event.key === 'F2' && project !== null && !readOnly) {
      event.preventDefault()
      startRename(project.id, 'section')
    }
  }

  return (
    <motion.section
      layout="position"
      variants={reduced ? variants.reducedFade : variants.pageEnter}
      initial="hidden"
      animate="visible"
      exit="exit"
      transition={{ layout: SPRING.soft }}
      aria-label={name}
      {...zone.handlers}
      className={cn(
        'relative -mx-2 rounded-xl px-2 pb-2 transition-[background-color,box-shadow] duration-(--dur-fast) ease-(--ease)',
        zone.state === 'move' && 'bg-agent/5 ring-agent ring-2',
        zone.candidate === 'move' && zone.state !== 'move' && 'ring-agent/30 ring-1',
        dragging && 'opacity-50',
      )}
    >
      {(zone.state === 'before' || zone.state === 'after') && (
        <span
          aria-hidden="true"
          className={cn(
            'bg-agent pointer-events-none absolute inset-x-2 z-10 h-0.5 rounded-full',
            zone.state === 'before' ? 'top-0' : 'bottom-0',
          )}
        />
      )}
      <header
        draggable={project !== null && !readOnly && !renaming}
        onDragStart={(event) => {
          if (project !== null) startProjectDrag(event, project.id)
        }}
        onDragEnd={endDrag}
        className="group flex h-11 items-center gap-2"
      >
        <button
          type="button"
          aria-expanded={!collapsed}
          aria-controls={bodyId}
          aria-label={collapsed ? `Abrir ${name}` : `Recolher ${name}`}
          onClick={() => {
            toggle(group.key)
          }}
          className="text-text-3 hover:text-text hover:bg-surface-3 grid size-7 place-items-center rounded-md transition-colors duration-(--dur-fast) pointer-coarse:size-11"
        >
          <motion.span
            initial={false}
            animate={{ rotate: collapsed ? 0 : 90 }}
            transition={reduced ? { duration: 0 } : SPRING.soft}
            className="grid place-items-center"
          >
            <ChevronRight size={15} aria-hidden="true" />
          </motion.span>
        </button>
        <ProjectDot color={project?.color ?? null} />
        {renaming && project !== null ? (
          <ProjectRenameInput
            name={project.name}
            className="font-display max-w-80 text-sm font-semibold"
            onCancel={stopRename}
            onCommit={(next) => {
              stopRename()
              actions.update.mutate({ id: project.id, name: next })
            }}
          />
        ) : (
          <button
            type="button"
            onClick={onOpen}
            onKeyDown={onKeyDown}
            title={project === null ? undefined : `${name} (F2 renomeia)`}
            className="font-display hover:text-agent min-w-0 truncate text-left text-sm font-semibold transition-colors duration-(--dur-fast)"
          >
            {name}
          </button>
        )}
        <span className="text-text-3 flex items-center gap-1 text-xs">
          <AnimatedCount value={count} />
          <span>{count === 1 ? 'workflow' : 'workflows'}</span>
        </span>
        <AnimatePresence>
          {zone.state === 'move' && (
            <motion.span
              key="drop"
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0, transition: { duration: DURATION.fast } }}
              exit={{ opacity: 0, transition: { duration: DURATION.fast } }}
              className="bg-agent text-on-accent rounded-full px-2 py-0.5 text-[11px] font-semibold"
            >
              Soltar para mover
            </motion.span>
          )}
        </AnimatePresence>
        <span className="flex-1" />
        {project !== null && (
          <ProjectMenu
            project={project}
            place="section"
            readOnly={readOnly}
            className="pointer-fine:opacity-0 pointer-fine:group-focus-within:opacity-100 pointer-fine:group-hover:opacity-100 pointer-fine:aria-expanded:opacity-100"
          />
        )}
      </header>
      <AnimatePresence initial={false}>
        {!collapsed && (
          <motion.div
            key="body"
            id={bodyId}
            variants={reduced ? variants.reducedFade : body}
            initial="hidden"
            animate="visible"
            exit="exit"
          >
            {group.items.length === 0 ? (
              <p className="border-border-strong text-text-3 grid min-h-20 place-items-center rounded-xl border border-dashed px-4 text-[13px]">
                Arraste workflows para cá
              </p>
            ) : (
              children
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </motion.section>
  )
}
