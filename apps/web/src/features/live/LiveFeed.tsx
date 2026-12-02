import { AnimatePresence, motion } from 'motion/react'
import { CircleCheckBig, CircleX, Flag, MessageSquareQuote, Play, Sparkles } from 'lucide-react'
import type { LiveEntry, LiveRun } from '@/shared/api/contract'
import { SPRING } from '@/shared/motion'
import { AGENT_COLOR_HEX } from '@/shared/ui/agentVisuals'
import { cn } from '@/shared/ui/cn'
import { relativeTime } from '@/shared/ui/relativeTime'
import { AGENT_STATUS_LABEL, RUN_STATUS_LABEL, STATUS_HEX } from './liveLabels'

const VISIBLE = 80

interface LiveFeedProps {
  run: LiveRun
  now: number
  reduced: boolean
}

function clock(iso: string): string {
  return new Date(iso).toLocaleTimeString('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  })
}

function EntryIcon({ entry, color }: { entry: LiveEntry; color: string }) {
  const common = { size: 13, strokeWidth: 2.4, 'aria-hidden': true } as const
  if (entry.kind === 'run_started') return <Play {...common} style={{ color }} />
  if (entry.kind === 'note') return <Sparkles {...common} style={{ color }} />
  if (entry.kind === 'run_finished') {
    if (entry.status === 'done') return <Flag {...common} style={{ color }} />
    return <CircleX {...common} style={{ color }} />
  }
  if (entry.status === 'done') return <CircleCheckBig {...common} style={{ color }} />
  if (entry.status === 'failed') return <CircleX {...common} style={{ color }} />
  return <MessageSquareQuote {...common} style={{ color }} />
}

function headline(entry: LiveEntry, run: LiveRun): { who: string; what: string; color: string } {
  if (entry.kind === 'run_started')
    return { who: run.clientName || 'IA', what: 'começou', color: '#22d3ee' }
  if (entry.kind === 'note') return { who: run.clientName || 'IA', what: 'disse', color: '#a78bfa' }
  if (entry.kind === 'run_finished') {
    const status =
      entry.status === 'done' || entry.status === 'failed' || entry.status === 'cancelled'
        ? entry.status
        : 'done'
    return {
      who: 'Execução',
      what: RUN_STATUS_LABEL[status].toLowerCase(),
      color: STATUS_HEX[status],
    }
  }
  const agent = run.agents.find((item) => item.key === entry.agent)
  const status =
    entry.status === 'idle' ||
    entry.status === 'working' ||
    entry.status === 'waiting' ||
    entry.status === 'done' ||
    entry.status === 'failed'
      ? entry.status
      : 'working'
  return {
    who: agent?.name ?? entry.agent ?? 'Agente',
    what: AGENT_STATUS_LABEL[status].toLowerCase(),
    color: agent === undefined ? '#22d3ee' : AGENT_COLOR_HEX[agent.color],
  }
}

export function LiveFeed({ run, now, reduced }: LiveFeedProps) {
  const entries = run.entries.slice(-VISIBLE).reverse()
  return (
    <section
      aria-label="Diário da IA"
      className="bg-surface-1/80 border-border flex min-h-0 flex-col rounded-2xl border backdrop-blur"
    >
      <header className="border-border flex items-center justify-between gap-2 border-b px-4 py-3">
        <h2 className="font-display flex items-center gap-2 text-[14px] font-semibold">
          <MessageSquareQuote size={15} className="text-skill" aria-hidden="true" />
          Diário da IA
        </h2>
        <span className="text-text-3 tabular font-mono text-[11px]">
          {run.entries.length} passos
        </span>
      </header>
      <ol
        className="relative flex max-h-[560px] min-h-[200px] flex-col overflow-y-auto px-4 py-3"
        aria-live="polite"
      >
        <span className="bg-border absolute top-5 bottom-5 left-[27px] w-px" aria-hidden="true" />
        <AnimatePresence initial={false}>
          {entries.map((entry) => {
            const { who, what, color } = headline(entry, run)
            const highlight = entry.kind === 'run_finished' || entry.kind === 'run_started'
            return (
              <motion.li
                key={entry.id}
                layout={!reduced}
                initial={reduced ? { opacity: 0 } : { opacity: 0, x: -14, filter: 'blur(6px)' }}
                animate={{ opacity: 1, x: 0, filter: 'blur(0px)' }}
                exit={{ opacity: 0 }}
                transition={SPRING.soft}
                className="relative flex gap-3 py-2"
              >
                <span
                  className="bg-surface-2 relative z-10 mt-0.5 grid size-6 shrink-0 place-items-center rounded-full border"
                  style={{ borderColor: `${color}77`, boxShadow: `0 0 14px -4px ${color}` }}
                >
                  <EntryIcon entry={entry} color={color} />
                </span>
                <div
                  className={cn('min-w-0 flex-1 rounded-lg', highlight && 'border px-3 py-2')}
                  style={
                    highlight ? { borderColor: `${color}44`, background: `${color}0f` } : undefined
                  }
                >
                  <p className="flex flex-wrap items-baseline gap-x-1.5 text-[12px]">
                    <span className="font-semibold" style={{ color }}>
                      {who}
                    </span>
                    <span className="text-text-3">{what}</span>
                    <time
                      dateTime={entry.at}
                      title={relativeTime(entry.at, now)}
                      className="text-text-3 ml-auto font-mono text-[10.5px]"
                    >
                      {clock(entry.at)}
                    </time>
                  </p>
                  {entry.text.length > 0 && (
                    <p className="text-text-2 mt-0.5 text-[12.5px] leading-snug break-words">
                      {entry.text}
                    </p>
                  )}
                </div>
              </motion.li>
            )
          })}
        </AnimatePresence>
      </ol>
    </section>
  )
}
