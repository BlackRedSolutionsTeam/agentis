import { AnimatePresence, motion } from 'motion/react'
import { Braces, Gem, MousePointer2, Terminal, TriangleAlert } from 'lucide-react'
import type { ReactNode } from 'react'
import type { ExportTargetId } from '@agentis/core'
import { DURATION, EASE, useEffectsLevel } from '@/shared/motion'
import { cn } from '@/shared/ui/cn'
import type { CoverageLevel, ExportTarget, ExportWarning } from '@agentis/core/export'
import { CoverageBadge } from './CoverageTable'

const ICONS: Record<ExportTargetId, ReactNode> = {
  'claude-code': <Terminal size={16} aria-hidden="true" />,
  codex: <Braces size={16} aria-hidden="true" />,
  cursor: <MousePointer2 size={16} aria-hidden="true" />,
  'gemini-cli': <Gem size={16} aria-hidden="true" />,
}

interface DestinationCardProps {
  target: ExportTarget
  selected: boolean
  onToggle: () => void
  warnings?: readonly ExportWarning[]
  delegationLabel?: string | null
  boardLevel?: CoverageLevel | null
}

function CheckMark({ selected }: { selected: boolean }) {
  const reduced = useEffectsLevel() === 'reduced'
  return (
    <span
      aria-hidden="true"
      className={cn(
        'mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-[5px] border transition duration-(--dur-fast) ease-(--ease)',
        selected ? 'border-agent bg-agent text-on-accent' : 'border-border-strong',
      )}
    >
      <svg viewBox="0 0 12 12" className="size-3" fill="none" stroke="currentColor">
        <motion.path
          d="M2.5 6.5 5 9l4.5-5.5"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
          initial={false}
          animate={{ pathLength: selected ? 1 : 0, opacity: selected ? 1 : 0 }}
          transition={{ duration: reduced ? 0 : DURATION.fast, ease: EASE.standard }}
        />
      </svg>
    </span>
  )
}

export function DestinationCard({
  target,
  selected,
  onToggle,
  warnings = [],
  delegationLabel = null,
  boardLevel = null,
}: DestinationCardProps) {
  const reduced = useEffectsLevel() === 'reduced'
  const unsupported = warnings.filter((warning) => warning.code === 'sessions-tool')
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={selected}
      onClick={onToggle}
      className={cn(
        'flex w-full items-start gap-3 rounded-lg border px-3 py-2 text-left transition duration-(--dur-fast) ease-(--ease) active:scale-[.99]',
        selected
          ? 'border-agent/55 bg-agent/8 shadow-[0_0_24px_-10px_var(--color-agent)]'
          : 'border-border bg-surface-2 hover:border-border-strong',
      )}
    >
      <span className={cn('mt-0.5 shrink-0', selected ? 'text-agent' : 'text-text-3')}>
        {ICONS[target.id]}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[13px] font-semibold">{target.label}</span>
        <span title={target.description} className="text-text-2 mt-0.5 line-clamp-2 text-xs">
          {target.description}
        </span>
        <span
          className="text-text-3 mt-1 block truncate font-mono text-[11px]"
          title={target.reads}
        >
          {target.reads}
        </span>
        <span className="mt-1.5 flex flex-wrap items-center gap-1.5">
          <AnimatePresence initial={false} mode="popLayout">
            {delegationLabel !== null && (
              <motion.span
                key={delegationLabel}
                initial={{ opacity: 0, y: reduced ? 0 : 4 }}
                animate={{
                  opacity: 1,
                  y: 0,
                  transition: { duration: DURATION.base, ease: EASE.standard },
                }}
                exit={{ opacity: 0, transition: { duration: DURATION.fast, ease: EASE.exit } }}
                className="bg-surface-3 border-border-strong text-text-2 rounded-md border px-1.5 py-0.5 text-[11px]"
              >
                {delegationLabel}
              </motion.span>
            )}
            {boardLevel !== null && (
              <motion.span
                key={`board-${boardLevel}`}
                initial={{ opacity: 0, y: reduced ? 0 : 4 }}
                animate={{
                  opacity: 1,
                  y: 0,
                  transition: { duration: DURATION.base, ease: EASE.standard },
                }}
                exit={{ opacity: 0, transition: { duration: DURATION.fast, ease: EASE.exit } }}
                className="text-text-3 flex items-center gap-1 text-[11px]"
              >
                Evita edição em conflito: <CoverageBadge level={boardLevel} />
              </motion.span>
            )}
          </AnimatePresence>
        </span>
        {selected && unsupported.length > 0 && (
          <motion.span
            initial={{ opacity: 0, y: reduced ? 0 : 4 }}
            animate={{
              opacity: 1,
              y: 0,
              transition: { duration: DURATION.base, ease: EASE.standard },
            }}
            title={unsupported.map((warning) => warning.message).join('\n')}
            className="text-warn mt-1.5 flex items-center gap-1 text-[11px] font-medium"
          >
            <TriangleAlert size={12} aria-hidden="true" />
            Sessões novas indisponíveis
          </motion.span>
        )}
      </span>
      <CheckMark selected={selected} />
    </button>
  )
}
