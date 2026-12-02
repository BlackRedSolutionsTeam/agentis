import { instanceNumber } from '@agentis/core'
import { AnimatePresence, motion } from 'motion/react'
import type { LiveAgent } from '@/shared/api/contract'
import { SPRING } from '@/shared/motion'
import { AGENT_COLOR_HEX, AGENT_ICON_COMPONENT } from '@/shared/ui/agentVisuals'
import { cn } from '@/shared/ui/cn'
import { StatusPill, Typewriter } from './LiveBits'
import { AGENT_STATUS_LABEL, displayName } from './liveLabels'
import { formatElapsed } from './liveState'

const ROLE_LABEL: Record<LiveAgent['role'], string> = {
  orchestrator: 'Orquestrador',
  subagent: 'Sub-agente',
  agent: 'Agente',
}

const STATUS_ORDER: Record<LiveAgent['status'], number> = {
  working: 0,
  waiting: 1,
  failed: 2,
  done: 3,
  idle: 4,
}

interface AgentCardProps {
  agent: LiveAgent
  now: number
  reduced: boolean
}

function AgentCard({ agent, now, reduced }: AgentCardProps) {
  const color = AGENT_COLOR_HEX[agent.color]
  const Icon = AGENT_ICON_COMPONENT[agent.icon]
  const busy = agent.status === 'working' || agent.status === 'waiting'
  const instance = instanceNumber(agent)
  const statusColor = agent.status === 'working' ? color : undefined
  const duration =
    agent.startedAt === null
      ? null
      : formatElapsed(
          agent.startedAt,
          agent.finishedAt === null ? now : Date.parse(agent.finishedAt),
        )

  return (
    <motion.li
      layout={!reduced}
      initial={reduced ? { opacity: 0 } : { opacity: 0, y: 12, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, scale: 0.97 }}
      transition={SPRING.soft}
      data-active={busy ? '' : undefined}
      className={cn(
        'live-border bg-surface-1/85 flex flex-col gap-3 rounded-xl p-4 backdrop-blur',
        agent.status === 'idle' && 'opacity-70',
      )}
      style={{ ['--live-color' as string]: color }}
    >
      <div className="flex items-center gap-3">
        <span
          className="relative grid size-10 shrink-0 place-items-center rounded-xl"
          style={{
            background: `${color}1f`,
            boxShadow: busy ? `0 0 22px -4px ${color}` : undefined,
          }}
        >
          <Icon size={19} style={{ color }} aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="flex min-w-0 items-center gap-1.5 text-[13.5px] font-semibold">
            <span className="truncate">{displayName(agent)}</span>
            {instance !== null && (
              <motion.span
                initial={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.6 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={SPRING.snappy}
                className="tabular shrink-0 rounded-full px-1.5 font-mono text-[10.5px]"
                style={{ background: `${color}24`, color }}
                aria-label={`instância ${instance}`}
              >
                #{instance}
              </motion.span>
            )}
          </p>
          <p className="text-text-3 truncate font-mono text-[11px]">
            {ROLE_LABEL[agent.role]} · {agent.key}
          </p>
        </div>
        <StatusPill
          status={agent.status}
          label={AGENT_STATUS_LABEL[agent.status]}
          color={statusColor}
        />
      </div>

      <p
        className={cn(
          'min-h-[2.6em] text-[12.5px] leading-snug',
          agent.task.length === 0 ? 'text-text-3 italic' : 'text-text-2',
        )}
        aria-live={busy ? 'polite' : undefined}
      >
        {agent.task.length === 0 ? (
          'Ainda sem tarefa.'
        ) : (
          <Typewriter key={agent.task} text={agent.task} reduced={reduced} caret={busy} />
        )}
      </p>

      <div className="flex items-center gap-3">
        <div className="bg-surface-3 h-1.5 flex-1 overflow-hidden rounded-full">
          <motion.div
            className={cn('h-full rounded-full', agent.status === 'working' && 'live-shimmer')}
            initial={false}
            animate={{ width: `${agent.progress ?? (agent.status === 'idle' ? 0 : 6)}%` }}
            transition={SPRING.soft}
            style={{
              background:
                agent.status === 'failed'
                  ? '#fb7185'
                  : `linear-gradient(90deg, ${color}99, ${color})`,
              boxShadow: busy ? `0 0 12px ${color}` : undefined,
            }}
          />
        </div>
        <span className="text-text-3 tabular w-[88px] shrink-0 text-right font-mono text-[11px]">
          {agent.progress === null ? '—' : `${agent.progress}%`}
          {duration === null ? '' : ` · ${duration}`}
        </span>
      </div>
    </motion.li>
  )
}

export function AgentCards({
  agents,
  now,
  reduced,
}: {
  agents: LiveAgent[]
  now: number
  reduced: boolean
}) {
  const ordered = [...agents].sort(
    (a, b) =>
      STATUS_ORDER[a.status] - STATUS_ORDER[b.status] ||
      a.name.localeCompare(b.name, 'pt-BR', { numeric: true }),
  )
  if (agents.length === 0) return null
  return (
    <motion.ul layout={!reduced} className="grid gap-3 sm:grid-cols-2">
      <AnimatePresence initial={false}>
        {ordered.map((agent) => (
          <AgentCard key={agent.key} agent={agent} now={now} reduced={reduced} />
        ))}
      </AnimatePresence>
    </motion.ul>
  )
}
