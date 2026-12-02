import { useQuery } from '@tanstack/react-query'
import { motion } from 'motion/react'
import { Check, FolderPlus, Search } from 'lucide-react'
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import type { ProjectSummary } from '@/shared/api/contract'
import { workflowListQuery } from '@/shared/api/workflowList'
import { SPRING } from '@/shared/motion'
import { cn } from '@/shared/ui/cn'
import { CONTROL_CLASS } from '@/shared/ui/Field'
import { Modal } from '@/shared/ui/Modal'
import { ProjectDot } from './ProjectBits'
import { effectiveProjectId, matchProjects, NO_PROJECT_LABEL } from './projectParams'
import { useProjectUi } from './projectUiStore'
import { useProjectActions, useProjectList } from './useProjects'

type MoveOption =
  | { kind: 'none'; key: string }
  | { kind: 'project'; key: string; project: ProjectSummary }
  | { kind: 'create'; key: string }

export interface MoveDialogProps {
  ids: readonly string[] | null
  onClose: () => void
  onChoose: (projectId: string | null) => void
  onCreate: (name: string) => void
}

export function MoveToProjectDialog({ ids, onClose, onChoose, onCreate }: MoveDialogProps) {
  const count = ids?.length ?? 0
  return (
    <Modal
      open={ids !== null}
      onClose={onClose}
      title={count > 1 ? `Mover ${count} workflows para…` : 'Mover para projeto'}
      className="max-w-[420px]"
      sheetOnMobile
    >
      {ids !== null && (
        <MovePicker ids={ids} onClose={onClose} onChoose={onChoose} onCreate={onCreate} />
      )}
    </Modal>
  )
}

function MovePicker({
  ids,
  onClose,
  onChoose,
  onCreate,
}: MoveDialogProps & { ids: readonly string[] }) {
  const listId = useId()
  const projects = useProjectList()
  const workflows = useQuery(workflowListQuery)
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const listRef = useRef<HTMLUListElement>(null)
  const items = projects.data?.items

  const current = useMemo(() => {
    if (workflows.data === undefined || items === undefined) return undefined
    const projectIds = new Set(items.map((item) => item.id))
    const chosen = workflows.data.filter((item) => ids.includes(item.id))
    const first = chosen[0]
    if (first === undefined) return undefined
    const value = effectiveProjectId(first, projectIds)
    return chosen.every((item) => effectiveProjectId(item, projectIds) === value)
      ? value
      : undefined
  }, [workflows.data, items, ids])

  const options = useMemo<MoveOption[]>(() => {
    const matched = matchProjects(items ?? [], query)
    const trimmed = query.trim()
    const showNone =
      trimmed === '' || NO_PROJECT_LABEL.toLowerCase().includes(trimmed.toLowerCase())
    return [
      ...(showNone ? [{ kind: 'none' as const, key: 'none' }] : []),
      ...matched.map((project) => ({ kind: 'project' as const, key: project.id, project })),
      { kind: 'create' as const, key: 'create' },
    ]
  }, [items, query])

  const activeIndex = Math.min(active, options.length - 1)

  useEffect(() => {
    listRef.current
      ?.querySelector<HTMLElement>(`[data-index="${activeIndex}"]`)
      ?.scrollIntoView({ block: 'nearest' })
  }, [activeIndex])

  function choose(option: MoveOption | undefined): void {
    if (option === undefined) return
    if (isCurrent(option)) {
      onClose()
      return
    }
    if (option.kind === 'create') onCreate(query.trim())
    else onChoose(option.kind === 'none' ? null : option.project.id)
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>): void {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault()
      const step = event.key === 'ArrowDown' ? 1 : -1
      setActive((activeIndex + step + options.length) % options.length)
    } else if (event.key === 'Home' || event.key === 'End') {
      event.preventDefault()
      setActive(event.key === 'Home' ? 0 : options.length - 1)
    } else if (event.key === 'Enter') {
      event.preventDefault()
      choose(options[activeIndex])
    }
  }

  function label(option: MoveOption): string {
    if (option.kind === 'none') return NO_PROJECT_LABEL
    if (option.kind === 'project') return option.project.name
    return query.trim() === '' ? 'Novo projeto…' : `Novo projeto «${query.trim()}»`
  }

  function isCurrent(option: MoveOption): boolean {
    if (current === undefined) return false
    if (option.kind === 'none') return current === null
    return option.kind === 'project' && option.project.id === current
  }

  return (
    <div className="flex min-h-0 flex-col gap-3 px-6 pt-3 pb-5">
      <div className="relative">
        <Search
          size={15}
          className="text-text-3 pointer-events-none absolute top-1/2 left-3 -translate-y-1/2"
          aria-hidden="true"
        />
        <input
          data-autofocus
          type="text"
          role="combobox"
          aria-expanded="true"
          aria-controls={listId}
          aria-activedescendant={`${listId}-${String(activeIndex)}`}
          aria-autocomplete="list"
          aria-label="Buscar projeto"
          placeholder="Buscar projeto…"
          autoComplete="off"
          spellCheck={false}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value)
            setActive(0)
          }}
          onKeyDown={onKeyDown}
          className={cn(CONTROL_CLASS, 'h-10 pl-9 text-base md:text-[13px]')}
        />
      </div>
      <ul
        ref={listRef}
        id={listId}
        role="listbox"
        aria-label="Projetos"
        className="-mx-2 flex max-h-[min(360px,50dvh)] flex-col gap-0.5 overflow-y-auto px-2"
      >
        {options.map((option, index) => {
          const selected = index === activeIndex
          const currentOne = isCurrent(option)
          return (
            <li
              key={option.key}
              id={`${listId}-${String(index)}`}
              data-index={index}
              role="option"
              aria-selected={selected}
              onPointerMove={() => {
                if (!selected) setActive(index)
              }}
              onClick={() => {
                choose(option)
              }}
              className={cn(
                'relative flex h-10 cursor-pointer items-center gap-2.5 rounded-md px-2.5 text-[13px] pointer-coarse:h-11',
                option.kind === 'create' && 'text-agent',
              )}
            >
              {selected && (
                <motion.span
                  layoutId={`${listId}-active`}
                  transition={SPRING.soft}
                  className="bg-surface-3 absolute inset-0 rounded-md"
                />
              )}
              <span className="relative flex min-w-0 flex-1 items-center gap-2.5">
                {option.kind === 'create' ? (
                  <FolderPlus size={15} aria-hidden="true" />
                ) : (
                  <ProjectDot color={option.kind === 'project' ? option.project.color : null} />
                )}
                <span className="truncate">{label(option)}</span>
                {option.kind === 'project' && (
                  <span className="text-text-3 tabular ml-auto text-xs">
                    {option.project.workflowCount}
                  </span>
                )}
                {currentOne && (
                  <span className="text-text-3 flex items-center gap-1 text-xs">
                    <Check size={13} aria-hidden="true" />
                    atual
                  </span>
                )}
              </span>
            </li>
          )
        })}
      </ul>
      <p className="text-text-3 text-[11px]">↑ ↓ para escolher · Enter para mover · Esc fecha</p>
    </div>
  )
}

export function MoveDialogHost() {
  const ids = useProjectUi((state) => state.moveIds)
  const closeMove = useProjectUi((state) => state.closeMove)
  const openNewProject = useProjectUi((state) => state.openNewProject)
  const actions = useProjectActions()
  return (
    <MoveToProjectDialog
      ids={ids}
      onClose={closeMove}
      onChoose={(projectId) => {
        if (ids !== null) actions.move.mutate({ ids, projectId })
        closeMove()
      }}
      onCreate={(name) => {
        closeMove()
        openNewProject({ moveIds: ids ?? [], name })
      }}
    />
  )
}
