import { motion } from 'motion/react'
import { Bot, FileText, Network } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { LIMITS } from '@agentis/core'
import type { WorkflowSummary } from '@/shared/api/contract'
import { SPRING, useEffectsLevel, variants } from '@/shared/motion'
import { preloadEditor } from '@/app/preloadEditor'
import { cn } from '@/shared/ui/cn'
import { relativeTime } from '@/shared/ui/relativeTime'
import { GraphThumb } from '@/shared/ui/GraphThumb'
import { CommunityBadge, isLinkedCopy } from '@/features/community'
import { isPickClick, useCardDrag } from './cardDrag'
import { WorkflowMenu, type WorkflowMenuHandlers } from './WorkflowMenu'

export interface WorkflowItemProps {
  workflow: WorkflowSummary
  now: number
  morph: boolean
  fresh: boolean
  readOnly: boolean
  renameSignal: number
  onRename: (name: string) => void
  handlers: WorkflowMenuHandlers
  selected: boolean
  layoutKey?: string | undefined
  onPick: () => void
  dragIds: () => readonly string[]
}

interface CountProps {
  icon: typeof Bot
  value: number
  label: string
}

export function Count({ icon: Icon, value, label }: CountProps) {
  return (
    <span
      title={`${value} ${label}`}
      className={cn(
        'bg-surface-2 text-text-2 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px]',
        value === 0 && 'text-text-3',
      )}
    >
      <Icon size={11} aria-hidden="true" />
      <span className="tabular">{value}</span>
      <span className="sr-only">{label}</span>
    </span>
  )
}

interface NameProps {
  name: string
  signal: number
  onRename: (name: string) => void
  className?: string
}

export function InlineName({ name, signal, onRename, className }: NameProps) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(name)
  const [error, setError] = useState<string | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const seen = useRef(signal)

  useEffect(() => {
    if (signal === seen.current) return
    seen.current = signal
    setDraft(name)
    setError(null)
    setEditing(true)
  }, [signal, name])

  useEffect(() => {
    if (!editing) return
    inputRef.current?.focus()
    inputRef.current?.select()
  }, [editing])

  function commit(): void {
    const next = draft.trim()
    if (next === name) {
      setEditing(false)
      return
    }
    if (next === '' || next.length > LIMITS.name) {
      setError(next === '' ? 'Informe um nome.' : `Use até ${LIMITS.name} caracteres.`)
      return
    }
    setEditing(false)
    onRename(next)
  }

  if (!editing) {
    return <span className={cn('block truncate', className)}>{name}</span>
  }

  return (
    <span className="relative z-20 block">
      <input
        ref={inputRef}
        value={draft}
        maxLength={LIMITS.name + 20}
        aria-label="Novo nome do workflow"
        aria-invalid={error !== null}
        onChange={(event) => {
          setDraft(event.target.value)
          if (error !== null) setError(null)
        }}
        onBlur={() => {
          if (error === null) commit()
          else setEditing(false)
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault()
            commit()
          } else if (event.key === 'Escape') {
            event.preventDefault()
            event.stopPropagation()
            setEditing(false)
          }
        }}
        className={cn(
          'ring-agent/60 bg-surface-2 w-full rounded-sm px-1 ring-1 outline-none',
          error !== null && 'shake ring-err/70',
          className,
        )}
      />
      {error !== null && (
        <span role="alert" className="text-err absolute top-full left-0 mt-0.5 text-[11px]">
          {error}
        </span>
      )}
    </span>
  )
}

export function WorkflowCard({
  workflow,
  now,
  morph,
  fresh,
  readOnly,
  renameSignal,
  onRename,
  handlers,
  selected,
  layoutKey,
  onPick,
  dragIds,
}: WorkflowItemProps) {
  const reduced = useEffectsLevel() === 'reduced'
  const drag = useCardDrag(workflow, readOnly, dragIds)
  const energy = workflow.thumbnail !== null && workflow.thumbnail.edges.length <= 40 && !reduced
  const surface = (
    <div className="bg-surface-1 relative aspect-[16/10] w-full overflow-hidden border-b border-(--color-border)">
      <div className="dot-grid" aria-hidden="true" />
      <GraphThumb thumbnail={workflow.thumbnail} className="absolute inset-0 size-full p-[10%]" />
    </div>
  )

  return (
    <motion.article
      layout
      layoutId={layoutKey}
      variants={reduced ? variants.reducedFade : variants.listItem}
      initial="hidden"
      animate="visible"
      exit="exit"
      transition={{ layout: SPRING.soft }}
      data-workflow-id={workflow.id}
      data-energy={energy ? 'on' : 'off'}
      aria-selected={selected}
      className={cn(
        'wf-card group bg-surface-2 border-border shadow-node relative rounded-xl border transition duration-(--dur-fast) ease-(--ease)',
        'pointer-fine:hover:-translate-y-px pointer-fine:hover:border-[color-mix(in_srgb,var(--color-agent)_55%,var(--color-border))] pointer-fine:hover:shadow-[0_0_26px_-6px_rgb(34_211_238/0.45)]',
        'active:scale-[.985] focus-within:border-[color-mix(in_srgb,var(--color-agent)_55%,var(--color-border))]',
        fresh && 'fresh-ring',
        selected && 'ring-agent border-agent/60 ring-2',
        drag.dragging && 'opacity-50',
      )}
    >
      <div {...drag.props} className="relative flex h-full flex-col rounded-xl">
        <button
          type="button"
          data-card-open
          aria-keyshortcuts="F2 Delete M"
          onClick={(event) => {
            if (isPickClick(event)) {
              event.preventDefault()
              onPick()
            } else handlers.onOpen()
          }}
          onPointerEnter={preloadEditor}
          onFocus={preloadEditor}
          aria-label={`Abrir ${workflow.name}`}
          className="absolute inset-0 z-10 rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
        />
        <div className="overflow-hidden rounded-t-xl">
          {morph ? (
            <motion.div layoutId={`wf-${workflow.id}`} style={{ borderRadius: 0 }}>
              {surface}
            </motion.div>
          ) : (
            surface
          )}
        </div>
        <div className="absolute top-2 right-2 z-20">
          <WorkflowMenu
            name={workflow.name}
            readOnly={readOnly}
            linked={isLinkedCopy(workflow.community)}
            {...handlers}
          />
        </div>
        <div className="flex flex-col gap-2 p-3">
          <InlineName
            name={workflow.name}
            signal={renameSignal}
            onRename={onRename}
            className="font-display text-sm font-semibold"
          />
          <div className="flex flex-wrap items-center gap-1.5">
            <Count icon={Bot} value={workflow.agentCount} label="agentes" />
            <Count icon={Network} value={workflow.delegationCount} label="delegações" />
            <Count icon={FileText} value={workflow.skillCount} label="skills" />
            <CommunityBadge community={workflow.community} />
          </div>
          <p
            className="text-text-3 text-xs"
            title={new Date(workflow.updatedAt).toLocaleString('pt-BR')}
          >
            Atualizado {relativeTime(workflow.updatedAt, now)}
          </p>
        </div>
      </div>
    </motion.article>
  )
}
