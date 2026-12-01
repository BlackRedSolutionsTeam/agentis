import { Ellipsis, Palette, Pencil, Trash2 } from 'lucide-react'
import { AnimatePresence, motion } from 'motion/react'
import { useRef, useState, type KeyboardEvent } from 'react'
import type { ProjectSummary } from '@/shared/api/contract'
import { useEffectsLevel, variants } from '@/shared/motion'
import { cn } from '@/shared/ui/cn'
import { Popover } from '@/shared/ui/Popover'
import { ProjectSwatches } from './ProjectBits'
import { useDeleteProject } from './useDeleteProject'
import { useProjectUi, type RenamePlace } from './projectUiStore'
import { useProjectActions } from './useProjects'

const ITEM =
  'flex h-10 w-full items-center gap-2.5 rounded-md px-2.5 text-left text-[13px] transition-colors duration-(--dur-fast) ease-(--ease) hover:bg-surface-3 focus-visible:bg-surface-3 pointer-coarse:h-11 disabled:opacity-50'

interface ProjectMenuProps {
  project: ProjectSummary
  place: RenamePlace
  readOnly?: boolean
  className?: string
  align?: 'start' | 'end'
}

export function ProjectMenu({
  project,
  place,
  readOnly = false,
  className,
  align = 'end',
}: ProjectMenuProps) {
  const [open, setOpen] = useState(false)
  const [colors, setColors] = useState(false)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const startRename = useProjectUi((state) => state.startRename)
  const actions = useProjectActions()
  const deleteProject = useDeleteProject()
  const reduced = useEffectsLevel() === 'reduced'

  function close(): void {
    setOpen(false)
    setColors(false)
    triggerRef.current?.focus()
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>): void {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
    const items = [
      ...(panelRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not(:disabled)') ??
        []),
    ]
    const index = items.findIndex((item) => item === document.activeElement)
    event.preventDefault()
    const step = event.key === 'ArrowDown' ? 1 : -1
    items[(index + step + items.length) % items.length]?.focus()
  }

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        if (next) setOpen(true)
        else close()
      }}
      align={align}
      portal
      panelLabel={`Ações do projeto ${project.name}`}
      className="w-60"
      trigger={
        <button
          ref={triggerRef}
          type="button"
          draggable={false}
          aria-label={`Ações do projeto ${project.name}`}
          aria-haspopup="menu"
          aria-expanded={open}
          onClick={(event) => {
            event.stopPropagation()
            setOpen((value) => !value)
          }}
          className={cn(
            'text-text-2 hover:text-text hover:bg-surface-3 grid size-7 place-items-center rounded-md transition duration-(--dur-fast) ease-(--ease) pointer-coarse:size-11',
            className,
          )}
        >
          <Ellipsis size={15} aria-hidden="true" />
        </button>
      }
    >
      <div
        ref={panelRef}
        role="menu"
        onKeyDown={onKeyDown}
        onClick={(event) => {
          event.stopPropagation()
        }}
        className="flex flex-col gap-0.5"
      >
        <button
          type="button"
          role="menuitem"
          disabled={readOnly}
          onClick={() => {
            setOpen(false)
            startRename(project.id, place)
          }}
          className={ITEM}
        >
          <Pencil size={15} aria-hidden="true" />
          Renomear
          <kbd className="text-text-3 ml-auto text-[11px]">F2</kbd>
        </button>
        <button
          type="button"
          role="menuitem"
          aria-expanded={colors}
          disabled={readOnly}
          onClick={() => {
            setColors((value) => !value)
          }}
          className={ITEM}
        >
          <Palette size={15} aria-hidden="true" />
          Mudar cor
        </button>
        <AnimatePresence initial={false}>
          {colors && (
            <motion.div
              key="colors"
              variants={reduced ? variants.reducedFade : variants.rowItem}
              initial="hidden"
              animate="visible"
              exit="exit"
              className="overflow-hidden px-2 pb-1"
            >
              <ProjectSwatches
                size="sm"
                label={`Cor do projeto ${project.name}`}
                value={project.color}
                onChange={(color) => {
                  if (color !== project.color) actions.update.mutate({ id: project.id, color })
                  close()
                }}
              />
            </motion.div>
          )}
        </AnimatePresence>
        <div className="bg-border my-1 h-px" role="separator" />
        <button
          type="button"
          role="menuitem"
          disabled={readOnly}
          onClick={() => {
            setOpen(false)
            void deleteProject(project)
          }}
          className={cn(ITEM, 'text-err hover:text-err')}
        >
          <Trash2 size={15} aria-hidden="true" />
          Excluir
        </button>
      </div>
    </Popover>
  )
}
