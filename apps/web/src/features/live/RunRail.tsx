import { liveRunProgress } from '@agentis/core'
import { motion } from 'motion/react'
import type { LiveRun } from '@/shared/api/contract'
import { SPRING } from '@/shared/motion'
import { cn } from '@/shared/ui/cn'
import { RUN_STATUS_LABEL, STATUS_HEX } from './liveLabels'

interface RunRailProps {
  runs: LiveRun[]
  selectedId: string
  onSelect: (id: string) => void
}

export function RunRail({ runs, selectedId, onSelect }: RunRailProps) {
  if (runs.length < 2) return null
  return (
    <div
      role="tablist"
      aria-label="Execuções"
      className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1"
    >
      {runs.map((run) => {
        const selected = run.id === selectedId
        const color = STATUS_HEX[run.status]
        const progress = liveRunProgress(run)
        return (
          <button
            key={run.id}
            type="button"
            role="tab"
            aria-selected={selected}
            onClick={() => {
              onSelect(run.id)
            }}
            className={cn(
              'relative flex w-[220px] shrink-0 flex-col gap-2 rounded-xl px-3.5 py-3 text-left transition-colors duration-(--dur-fast)',
              selected ? 'text-text' : 'text-text-2 hover:bg-surface-2/60',
            )}
          >
            {selected && (
              <motion.span
                layoutId="live-run-ind"
                transition={SPRING.soft}
                className="bg-surface-2 border-border-strong absolute inset-0 rounded-xl border"
                style={{ boxShadow: `0 0 28px -14px ${color}` }}
              />
            )}
            <span className="relative flex items-center gap-2">
              <span className="relative flex size-2 shrink-0">
                {run.status === 'running' && (
                  <span
                    className="absolute inset-0 animate-ping rounded-full"
                    style={{ background: color }}
                  />
                )}
                <span className="relative size-2 rounded-full" style={{ background: color }} />
              </span>
              <span className="truncate text-[12.5px] font-semibold">{run.title}</span>
            </span>
            <span className="relative flex items-center gap-2">
              <span className="bg-surface-3 h-1 flex-1 overflow-hidden rounded-full">
                <motion.span
                  className="block h-full rounded-full"
                  initial={false}
                  animate={{ width: `${progress}%` }}
                  transition={SPRING.soft}
                  style={{ background: color }}
                />
              </span>
              <span className="text-text-3 shrink-0 text-[10.5px]">
                {RUN_STATUS_LABEL[run.status]}
              </span>
            </span>
          </button>
        )
      })}
    </div>
  )
}
