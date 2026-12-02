import { AnimatePresence, motion } from 'motion/react'
import { Eraser, Sparkles } from 'lucide-react'
import { useState } from 'react'
import { workflowPath } from '@/app/appNav'
import { errorMessage } from '@/shared/api/http'
import { clearFinishedLiveRuns, dismissLiveRun, startLiveDemo } from '@/shared/api/liveApi'
import { useEffectsLevel, variants } from '@/shared/motion'
import { Button } from '@/shared/ui/Button'
import { cn } from '@/shared/ui/cn'
import { toast } from '@/shared/ui/toastStore'
import { useNow } from '@/shared/ui/useNow'
import { AgentCards } from './AgentCards'
import { Confetti, FinishBanner } from './Celebration'
import { EmptyRoom } from './EmptyRoom'
import { LiveFeed } from './LiveFeed'
import { LiveStage } from './LiveStage'
import { RunHeader } from './RunHeader'
import { RunRail } from './RunRail'
import { RunTimeline } from './RunTimeline'
import { pickRun } from './liveState'
import { useLiveRoom, type LiveConnection } from './useLiveRoom'
import './live.css'

const CELEBRATE_MS = 5000

const CONNECTION: Record<LiveConnection, { label: string; color: string }> = {
  connecting: { label: 'Conectando…', color: '#8593b2' },
  live: { label: 'Conectado em tempo real', color: '#34d399' },
  reconnecting: { label: 'Reconectando…', color: '#fbbf24' },
}

function OnAir({ count }: { count: number }) {
  const live = count > 0
  return (
    <span
      className={cn(
        'inline-flex h-7 items-center gap-2 rounded-full border px-3 text-[11px] font-bold tracking-[0.16em]',
        live ? 'border-err/50 bg-err/10 text-err' : 'border-border bg-surface-2 text-text-3',
      )}
    >
      <span className={cn('size-2 rounded-full', live ? 'bg-err live-on-air' : 'bg-text-3')} />
      {live ? `NO AR · ${count}` : 'EM ESPERA'}
    </span>
  )
}

export function LivePage() {
  const reduced = useEffectsLevel() === 'reduced'
  const { runs, connection, dispatch } = useLiveRoom()
  const now = useNow(1000)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [demoPending, setDemoPending] = useState(false)
  const [closing, setClosing] = useState(false)
  const run = pickRun(runs, selectedId)
  const running = runs.filter((item) => item.status === 'running').length
  const finished = runs.length - running
  const status = CONNECTION[connection]
  const celebrate =
    run !== undefined &&
    !reduced &&
    run.status === 'done' &&
    run.finishedAt !== null &&
    now - Date.parse(run.finishedAt) < CELEBRATE_MS

  function runDemo(): void {
    setDemoPending(true)
    void startLiveDemo()
      .then((created) => {
        setSelectedId(created.id)
      })
      .catch((cause: unknown) => {
        toast(errorMessage(cause, 'Não foi possível começar a simulação.'), { kind: 'error' })
      })
      .finally(() => {
        setDemoPending(false)
      })
  }

  function closeRun(runId: string): void {
    setClosing(true)
    void dismissLiveRun(runId)
      .then((removed) => {
        dispatch({ type: 'removed', runIds: removed })
        setSelectedId(null)
      })
      .catch((cause: unknown) => {
        toast(errorMessage(cause, 'Não foi possível fechar a execução.'), { kind: 'error' })
      })
      .finally(() => {
        setClosing(false)
      })
  }

  function clearFinished(): void {
    void clearFinishedLiveRuns()
      .then((removed) => {
        toast(
          removed.length === 1 ? '1 execução removida.' : `${removed.length} execuções removidas.`,
        )
      })
      .catch((cause: unknown) => {
        toast(errorMessage(cause, 'Não foi possível limpar.'), { kind: 'error' })
      })
  }

  return (
    <div className="mx-auto flex w-full max-w-(--content-max) flex-col gap-5 px-4 pt-6 pb-28 md:px-6 md:pb-10 lg:px-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="font-display text-3xl font-bold tracking-tight">
              <span className="live-text-gradient">Ao vivo</span>
            </h1>
            <OnAir count={running} />
          </div>
          <p className="text-text-2 mt-1 flex items-center gap-2 text-[13px]">
            <span
              className="size-1.5 rounded-full"
              style={{ background: status.color, boxShadow: `0 0 8px ${status.color}` }}
              aria-hidden="true"
            />
            <span role="status">{status.label}</span>
            <span className="text-text-3">· a IA narra aqui o trabalho dos seus agentes</span>
          </p>
        </div>
        <div className="flex items-center gap-2">
          {finished > 0 && (
            <Button variant="ghost" onClick={clearFinished}>
              <Eraser size={14} aria-hidden="true" />
              Limpar concluídas
            </Button>
          )}
          {runs.length > 0 && (
            <Button variant="accent" disabled={demoPending} onClick={runDemo}>
              <Sparkles size={14} aria-hidden="true" />
              Simular execução
            </Button>
          )}
        </div>
      </header>

      <AnimatePresence mode="wait" initial={false}>
        {run === undefined ? (
          <motion.div
            key="empty"
            variants={reduced ? variants.reducedFade : variants.fade}
            initial="hidden"
            animate="visible"
            exit="exit"
          >
            <EmptyRoom reduced={reduced} demoPending={demoPending} onDemo={runDemo} />
          </motion.div>
        ) : (
          <motion.div
            key="room"
            variants={reduced ? variants.reducedFade : variants.fade}
            initial="hidden"
            animate="visible"
            exit="exit"
            className="flex flex-col gap-5"
          >
            <RunRail runs={runs} selectedId={run.id} onSelect={setSelectedId} />
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={run.id}
                variants={reduced ? variants.reducedFade : variants.pageEnter}
                initial="hidden"
                animate="visible"
                exit="exit"
                className="flex flex-col gap-5"
              >
                <RunHeader
                  run={run}
                  now={now}
                  workflowHref={run.workflowId === null ? null : workflowPath(run.workflowId)}
                  closing={closing}
                  onClose={() => {
                    closeRun(run.id)
                  }}
                />
                <FinishBanner run={run} reduced={reduced} />
                <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
                  <div className="flex min-w-0 flex-col gap-5">
                    <div className="relative">
                      <LiveStage run={run} reduced={reduced} />
                      {celebrate && <Confetti key={run.id} run={run} />}
                    </div>
                    <AgentCards agents={run.agents} now={now} reduced={reduced} />
                    <AnimatePresence initial={false}>
                      {run.status !== 'running' && (
                        <RunTimeline key={run.id} run={run} reduced={reduced} />
                      )}
                    </AnimatePresence>
                  </div>
                  <div className="lg:sticky lg:top-4">
                    <LiveFeed run={run} now={now} reduced={reduced} />
                  </div>
                </div>
              </motion.div>
            </AnimatePresence>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
