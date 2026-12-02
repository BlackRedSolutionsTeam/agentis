import { liveRunProgress } from '@agentis/core'
import { motion } from 'motion/react'
import { Bot, Clock, ExternalLink, FlaskConical, Users, X } from 'lucide-react'
import { Link } from 'react-router'
import type { LiveRun } from '@/shared/api/contract'
import { SPRING } from '@/shared/motion'
import { Button } from '@/shared/ui/Button'
import { cn } from '@/shared/ui/cn'
import { AnimatedNumber, ProgressRing, StatusPill } from './LiveBits'
import { RUN_STATUS_LABEL, STATUS_HEX } from './liveLabels'
import { formatElapsed } from './liveState'

interface RunHeaderProps {
  run: LiveRun
  now: number
  workflowHref: string | null
  closing: boolean
  onClose: () => void
}

function Chip({ icon, children }: { icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <span className="bg-surface-2/80 border-border text-text-2 inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-[11.5px]">
      {icon}
      {children}
    </span>
  )
}

function closeLabel(run: LiveRun): string {
  if (run.status !== 'running') return 'Fechar'
  return run.demo ? 'Encerrar simulação' : 'Parar de acompanhar'
}

export function RunHeader({ run, now, workflowHref, closing, onClose }: RunHeaderProps) {
  const progress = liveRunProgress(run)
  const running = run.status === 'running'
  const color = STATUS_HEX[run.status]
  const active = run.agents.filter((agent) => agent.status === 'working').length
  const done = run.agents.filter((agent) => agent.status === 'done').length
  const end = run.finishedAt === null ? now : Date.parse(run.finishedAt)

  return (
    <motion.section
      layout="position"
      transition={SPRING.soft}
      data-active={running ? '' : undefined}
      className="live-border bg-surface-1/85 flex flex-col gap-5 rounded-2xl p-5 backdrop-blur md:flex-row md:items-center"
      style={{ ['--live-color' as string]: color }}
    >
      <div className="min-w-0 flex-1">
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <StatusPill status={run.status} label={RUN_STATUS_LABEL[run.status]} />
          {run.demo && (
            <span className="text-skill border-skill/40 bg-skill/10 inline-flex h-6 items-center gap-1 rounded-full border px-2.5 text-[11px] font-semibold">
              <FlaskConical size={12} aria-hidden="true" />
              Simulação
            </span>
          )}
          <Button
            variant="ghost"
            className="ml-auto h-7 px-2.5 text-[12px]"
            disabled={closing}
            onClick={onClose}
          >
            <X size={14} aria-hidden="true" />
            {closeLabel(run)}
          </Button>
        </div>
        <h2 className="font-display text-xl leading-tight font-semibold tracking-tight md:text-2xl">
          {run.title}
        </h2>
        {run.goal.length > 0 && run.goal !== run.title && (
          <p className="text-text-2 mt-1 max-w-2xl text-[13px] leading-relaxed">{run.goal}</p>
        )}
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Chip icon={<Bot size={13} aria-hidden="true" />}>{run.clientName || 'IA'}</Chip>
          <Chip icon={<Clock size={13} aria-hidden="true" />}>
            <span className="tabular font-mono">{formatElapsed(run.startedAt, end)}</span>
          </Chip>
          <Chip icon={<Users size={13} aria-hidden="true" />}>
            {active > 0 ? `${active} trabalhando · ` : ''}
            {done}/{run.agents.length} concluídos
          </Chip>
          {workflowHref !== null && (
            <Link
              to={workflowHref}
              className="text-agent hover:bg-agent/10 inline-flex h-7 items-center gap-1.5 rounded-full px-2.5 text-[11.5px] font-medium transition-colors duration-(--dur-fast)"
            >
              Abrir o time no canvas
              <ExternalLink size={12} aria-hidden="true" />
            </Link>
          )}
        </div>
      </div>
      <div className="relative grid size-[112px] shrink-0 place-items-center self-center">
        <ProgressRing value={progress} size={112} stroke={8} color={color} />
        <div className="absolute inset-0 grid place-items-center">
          <div className="text-center">
            <div
              className={cn(
                'font-display text-[26px] leading-none font-bold',
                running && 'live-text-gradient',
              )}
              style={running ? undefined : { color }}
            >
              <AnimatedNumber value={progress} suffix="%" />
            </div>
            <div className="text-text-3 mt-1 text-[10px] tracking-[0.14em] uppercase">
              progresso
            </div>
          </div>
        </div>
      </div>
    </motion.section>
  )
}
