import { motion } from 'motion/react'
import { Bot, FileText, Network } from 'lucide-react'
import { SPRING, useEffectsLevel, variants } from '@/shared/motion'
import { preloadEditor } from '@/app/preloadEditor'
import { cn } from '@/shared/ui/cn'
import { relativeTime } from '@/shared/ui/relativeTime'
import { GraphThumb } from '@/shared/ui/GraphThumb'
import { CommunityBadge, isLinkedCopy } from '@/features/community'
import { isPickClick, useCardDrag } from './cardDrag'
import { Count, InlineName, type WorkflowItemProps } from './WorkflowCard'
import { WorkflowMenu } from './WorkflowMenu'

export function WorkflowRow({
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
  const thumb = (
    <div className="bg-surface-1 relative h-14 w-24 shrink-0 overflow-hidden rounded-md border border-(--color-border)">
      <GraphThumb thumbnail={workflow.thumbnail} className="absolute inset-0 size-full p-1" />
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
      data-energy="off"
      aria-selected={selected}
      className={cn(
        'wf-card group bg-surface-2 border-border relative rounded-lg border transition duration-(--dur-fast) ease-(--ease)',
        'pointer-fine:hover:border-[color-mix(in_srgb,var(--color-agent)_55%,var(--color-border))] active:scale-[.995]',
        fresh && 'fresh-ring',
        selected && 'ring-agent border-agent/60 ring-2',
        drag.dragging && 'opacity-50',
      )}
    >
      <div
        {...drag.props}
        className="relative flex min-h-16 items-center gap-3 rounded-lg p-2 pr-3"
      >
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
          className="absolute inset-0 z-10 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
        />
        <label className="relative z-20 grid size-8 shrink-0 place-items-center pointer-coarse:size-11">
          <input
            type="checkbox"
            checked={selected}
            disabled={readOnly}
            aria-label={`Selecionar ${workflow.name}`}
            onChange={onPick}
            className="accent-agent size-4 cursor-pointer"
          />
        </label>
        {morph ? <motion.div layoutId={`wf-${workflow.id}`}>{thumb}</motion.div> : thumb}
        <div className="min-w-0 flex-1">
          <InlineName
            name={workflow.name}
            signal={renameSignal}
            onRename={onRename}
            className="font-display text-sm font-semibold"
          />
          <p className="text-text-3 mt-0.5 flex min-w-0 items-center gap-2 text-xs">
            <span className="truncate">Atualizado {relativeTime(workflow.updatedAt, now)}</span>
            <CommunityBadge community={workflow.community} />
          </p>
        </div>
        <div className="hidden items-center gap-1.5 sm:flex">
          <Count icon={Bot} value={workflow.agentCount} label="agentes" />
          <Count icon={Network} value={workflow.delegationCount} label="delegações" />
          <Count icon={FileText} value={workflow.skillCount} label="skills" />
        </div>
        <div className="relative z-20">
          <WorkflowMenu
            name={workflow.name}
            readOnly={readOnly}
            linked={isLinkedCopy(workflow.community)}
            {...handlers}
          />
        </div>
      </div>
    </motion.article>
  )
}
