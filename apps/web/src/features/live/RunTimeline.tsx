import { liveRunReport } from '@agentis/core'
import { motion } from 'motion/react'
import { Flag, GanttChart, Wrench } from 'lucide-react'
import { useMemo } from 'react'
import type { LiveRun } from '@/shared/api/contract'
import { SPRING, STAGGER } from '@/shared/motion'
import { AGENT_COLOR_HEX } from '@/shared/ui/agentVisuals'
import { cn } from '@/shared/ui/cn'
import { STATUS_HEX } from './liveLabels'
import { timelineLayout, type TimelineBar } from './timelineLayout'

interface BarRowProps {
  bar: TimelineBar
  color: string
  index: number
  reduced: boolean
}

function BarRow({ bar, color, index, reduced }: BarRowProps) {
  const delay = reduced ? 0 : Math.min(index, STAGGER.maxItems) * (STAGGER.stepMs / 1000)
  const fill = bar.status === 'failed' ? STATUS_HEX.failed : color
  return (
    <li className="flex flex-col gap-1.5" data-critical={bar.critical ? '' : undefined}>
      <div className="flex items-baseline justify-between gap-3" aria-hidden="true">
        <span className="flex min-w-0 items-center gap-1.5 text-[12.5px] font-semibold">
          <span className="truncate">{bar.name}</span>
          {bar.critical && (
            <span className="live-timeline-flag inline-flex shrink-0 items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] font-bold tracking-wide">
              <Flag size={10} />
              Crítico
            </span>
          )}
        </span>
        <span className="text-text-3 tabular shrink-0 font-mono text-[11px]">
          {bar.hasTime ? bar.durationLabel : 'sem tempo registrado'}
        </span>
      </div>
      <div
        role="img"
        tabIndex={0}
        aria-label={bar.ariaLabel}
        className="live-timeline-track relative h-3 rounded-full outline-none focus-visible:ring-2 focus-visible:ring-(--color-focus)"
      >
        {bar.hasTime && bar.waitWidthPct > 0 && (
          <motion.span
            aria-hidden="true"
            className="live-timeline-wait absolute inset-y-[3px] rounded-full"
            style={{ left: `${bar.waitLeftPct}%`, width: `${bar.waitWidthPct}%` }}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ ...SPRING.soft, delay }}
          />
        )}
        {bar.hasTime && (
          <motion.span
            aria-hidden="true"
            className={cn(
              'absolute inset-y-0 origin-left rounded-full',
              bar.critical && 'live-timeline-critical',
            )}
            style={{
              left: `${bar.leftPct}%`,
              width: `${bar.widthPct}%`,
              background: `linear-gradient(90deg, ${fill}99, ${fill})`,
              boxShadow: bar.critical ? `0 0 12px ${fill}` : undefined,
            }}
            initial={reduced ? { opacity: 0 } : { opacity: 0, scaleX: 0 }}
            animate={{ opacity: 1, scaleX: 1 }}
            transition={{ ...SPRING.soft, delay }}
          />
        )}
      </div>
      <div
        className="text-text-3 flex flex-wrap gap-x-3 gap-y-0.5 font-mono text-[10.5px]"
        aria-hidden="true"
      >
        {bar.rangeLabel !== null && <span className="tabular">{bar.rangeLabel}</span>}
        {bar.waitLabel !== null && <span className="tabular">espera {bar.waitLabel}</span>}
        {bar.metricsLabel !== null && (
          <span className="inline-flex items-center gap-1">
            <Wrench size={10} />
            {bar.metricsLabel}
          </span>
        )}
      </div>
    </li>
  )
}

export function RunTimeline({ run, reduced }: { run: LiveRun; reduced: boolean }) {
  const layout = useMemo(() => timelineLayout(liveRunReport(run)), [run])
  const colors = useMemo(
    () => new Map(run.agents.map((agent) => [agent.key, AGENT_COLOR_HEX[agent.color]])),
    [run.agents],
  )
  if (layout.stages.length === 0) return null
  let index = 0

  return (
    <motion.section
      aria-labelledby="live-timeline-title"
      className="live-border bg-surface-1/85 flex flex-col gap-4 rounded-2xl p-4 backdrop-blur md:p-5"
      initial={reduced ? { opacity: 0 } : { opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0 }}
      transition={SPRING.soft}
    >
      <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
        <div className="min-w-0">
          <h2
            id="live-timeline-title"
            className="font-display flex items-center gap-2 text-lg font-bold tracking-tight"
          >
            <GanttChart size={17} aria-hidden="true" className="text-text-2" />
            Linha do tempo
          </h2>
          <p className="text-text-3 mt-0.5 text-[12px]">
            {layout.hasTime
              ? `Execução de ${layout.totalLabel ?? ''}. Cada barra mostra quando o agente começou, quanto durou e quanto esperou a etapa anterior.`
              : 'Esta execução não registrou tempos por agente.'}
          </p>
        </div>
        {layout.criticalLabel !== null && (
          <p className="live-timeline-flag rounded-xl px-3 py-1.5 text-[12px]">
            <span className="font-bold">Caminho crítico: {layout.criticalLabel}</span>
            <span className="text-text-2"> · {layout.criticalNames.join(' → ')}</span>
          </p>
        )}
      </header>

      {layout.hasTime && (
        <div className="relative h-4" aria-hidden="true">
          {layout.ticks.map((tick, position) => (
            <span
              key={tick.pct}
              className={cn(
                'text-text-3 absolute top-0 font-mono text-[10px] whitespace-nowrap',
                position === 0
                  ? ''
                  : position === layout.ticks.length - 1
                    ? '-translate-x-full'
                    : '-translate-x-1/2',
                position % 2 === 1 && 'max-sm:hidden',
              )}
              style={{ left: `${tick.pct}%` }}
            >
              {tick.label}
            </span>
          ))}
        </div>
      )}

      <div className="flex flex-col gap-5">
        {layout.stages.map((stage) => (
          <section
            key={stage.id}
            aria-label={`${stage.title}${stage.durationLabel === null ? '' : `, ${stage.durationLabel}`}`}
            className="relative flex flex-col gap-3"
          >
            {layout.hasTime && (
              <div
                className="pointer-events-none absolute inset-x-0 top-7 bottom-0"
                aria-hidden="true"
              >
                {layout.ticks.map((tick) => (
                  <span
                    key={tick.pct}
                    className="live-timeline-grid absolute inset-y-0 w-px"
                    style={{ left: `${tick.pct}%` }}
                  />
                ))}
              </div>
            )}
            <div className="relative flex items-baseline justify-between gap-3">
              <h3 className="text-text-2 text-[11px] font-bold tracking-[0.14em] uppercase">
                {stage.title}
              </h3>
              <span className="text-text-3 tabular font-mono text-[11px]">
                {stage.durationLabel === null ? '' : `total ${stage.durationLabel}`}
              </span>
            </div>
            <ul className="relative flex flex-col gap-3">
              {stage.bars.map((bar) => (
                <BarRow
                  key={bar.key}
                  bar={bar}
                  color={colors.get(bar.key) ?? STATUS_HEX.idle}
                  index={index++}
                  reduced={reduced}
                />
              ))}
            </ul>
          </section>
        ))}
      </div>

      {layout.totalsLabel !== null && (
        <p className="text-text-2 border-t pt-3 text-[12px]">
          <span className="text-text-3">Total da execução: </span>
          {layout.totalsLabel}
        </p>
      )}
    </motion.section>
  )
}
