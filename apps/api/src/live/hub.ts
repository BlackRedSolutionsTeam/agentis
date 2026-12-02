import {
  LIVE_LIMITS,
  applyLiveReports,
  finishLiveRun,
  startLiveRun,
  type LiveBatchChange,
  type LiveChange,
  type LiveError,
  type LiveFinish,
  type LiveReport,
  type LiveTeam,
  type Result,
} from '@agentis/core'
import {
  liveRunHeadSchema,
  type LiveEntry,
  type LiveRun,
  type LiveRunHead,
} from '@agentis/core/contract'

export type LiveEvent =
  | { type: 'run'; data: LiveRunHead }
  | { type: 'entry'; data: { runId: string; entry: LiveEntry } }
  | { type: 'removed'; data: { runIds: string[] } }

export interface LiveStartInput {
  title: string
  goal: string
  workflowId: string | null
  clientName: string
  demo: boolean
  team: LiveTeam | null
}

export type LiveHubError = LiveError | { code: 'run_not_found'; message: string }

export interface LiveSubscription {
  close: () => void
}

export interface LiveHub {
  list: (userId: string) => LiveRun[]
  get: (userId: string, runId: string) => LiveRun | undefined
  start: (userId: string, input: LiveStartInput) => LiveRun
  report: (userId: string, runId: string, report: LiveReport) => Result<LiveRun, LiveHubError>
  reportMany: (
    userId: string,
    runId: string,
    reports: LiveReport[],
  ) => Result<LiveRun, LiveHubError>
  finish: (userId: string, runId: string, finish: LiveFinish) => Result<LiveRun, LiveHubError>
  clearFinished: (userId: string) => string[]
  dismiss: (userId: string, runId: string) => boolean
  subscribe: (
    userId: string,
    listener: (event: LiveEvent) => void,
    onClose: () => void,
  ) => LiveSubscription
  connectionCount: (userId: string) => number
  closeUser: (userId: string) => void
}

interface Listener {
  userId: string
  listener: (event: LiveEvent) => void
  onClose: () => void
}

export interface LiveHubOptions {
  now?: () => Date
  newId?: () => string
}

function headOf(run: LiveRun): LiveRunHead {
  return liveRunHeadSchema.parse(run)
}

export function createLiveHub(options: LiveHubOptions = {}): LiveHub {
  const now = options.now ?? (() => new Date())
  const newId = options.newId ?? (() => crypto.randomUUID())
  const runsByUser = new Map<string, LiveRun[]>()
  const listeners = new Set<Listener>()

  function emit(userId: string, event: LiveEvent): void {
    for (const entry of listeners) {
      if (entry.userId === userId) entry.listener(event)
    }
  }

  function stamp() {
    return { entryId: newId(), now: now().toISOString() }
  }

  function prune(userId: string): LiveRun[] {
    const runs = runsByUser.get(userId) ?? []
    const limit = now().getTime() - LIVE_LIMITS.staleAfterMs
    const fresh = runs.filter((run) => Date.parse(run.updatedAt) >= limit)
    const removed = runs.filter((run) => !fresh.includes(run)).map((run) => run.id)
    runsByUser.set(userId, fresh)
    if (removed.length > 0) emit(userId, { type: 'removed', data: { runIds: removed } })
    return fresh
  }

  function store(userId: string, run: LiveRun): void {
    const runs = runsByUser.get(userId) ?? []
    runsByUser.set(
      userId,
      runs.map((item) => (item.id === run.id ? run : item)),
    )
  }

  function publishBatch(userId: string, change: LiveBatchChange): LiveRun {
    store(userId, change.run)
    emit(userId, { type: 'run', data: headOf(change.run) })
    for (const entry of change.entries) {
      emit(userId, { type: 'entry', data: { runId: change.run.id, entry } })
    }
    return change.run
  }

  function publish(userId: string, change: LiveChange): LiveRun {
    return publishBatch(userId, { run: change.run, entries: [change.entry] })
  }

  function single(result: Result<LiveChange, LiveError>): Result<LiveBatchChange, LiveError> {
    if (!result.ok) return result
    return { ok: true, value: { run: result.value.run, entries: [result.value.entry] } }
  }

  function cancelOldestActive(userId: string): void {
    const active = (runsByUser.get(userId) ?? []).filter((run) => run.status === 'running')
    if (active.length < LIVE_LIMITS.activeRunsPerUser) return
    const oldest = [...active].sort((a, b) => a.updatedAt.localeCompare(b.updatedAt))[0]
    if (oldest === undefined) return
    const result = finishLiveRun(
      oldest,
      { status: 'cancelled', summary: 'Encerrada para abrir espaço a uma execução nova.' },
      stamp(),
    )
    if (result.ok) publish(userId, result.value)
  }

  function dropOverflow(userId: string): void {
    const runs = runsByUser.get(userId) ?? []
    if (runs.length <= LIVE_LIMITS.runsPerUser) return
    const finished = runs
      .filter((run) => run.status !== 'running')
      .sort((a, b) => a.updatedAt.localeCompare(b.updatedAt))
    const drop = finished.slice(0, runs.length - LIVE_LIMITS.runsPerUser).map((run) => run.id)
    if (drop.length === 0) return
    runsByUser.set(
      userId,
      runs.filter((run) => !drop.includes(run.id)),
    )
    emit(userId, { type: 'removed', data: { runIds: drop } })
  }

  function update(
    userId: string,
    runId: string,
    change: (run: LiveRun) => Result<LiveBatchChange, LiveError>,
  ): Result<LiveRun, LiveHubError> {
    const run = prune(userId).find((item) => item.id === runId)
    if (run === undefined) {
      return {
        ok: false,
        error: { code: 'run_not_found', message: 'Run not found. Start one with live_start.' },
      }
    }
    const result = change(run)
    if (!result.ok) return result
    return { ok: true, value: publishBatch(userId, result.value) }
  }

  return {
    list: (userId) => [...prune(userId)].sort((a, b) => b.startedAt.localeCompare(a.startedAt)),
    get: (userId, runId) => runsByUser.get(userId)?.find((run) => run.id === runId),
    start: (userId, input) => {
      prune(userId)
      cancelOldestActive(userId)
      const change = startLiveRun({ id: newId(), ...input }, stamp())
      runsByUser.set(userId, [...(runsByUser.get(userId) ?? []), change.run])
      publish(userId, change)
      dropOverflow(userId)
      return change.run
    },
    report: (userId, runId, report) =>
      update(userId, runId, (run) => applyLiveReports(run, [report], stamp)),
    reportMany: (userId, runId, reports) =>
      update(userId, runId, (run) => applyLiveReports(run, reports, stamp)),
    finish: (userId, runId, finish) =>
      update(userId, runId, (run) => single(finishLiveRun(run, finish, stamp()))),
    clearFinished: (userId) => {
      const runs = prune(userId)
      const removed = runs.filter((run) => run.status !== 'running').map((run) => run.id)
      runsByUser.set(
        userId,
        runs.filter((run) => run.status === 'running'),
      )
      if (removed.length > 0) emit(userId, { type: 'removed', data: { runIds: removed } })
      return removed
    },
    dismiss: (userId, runId) => {
      const runs = prune(userId)
      const run = runs.find((item) => item.id === runId)
      if (run === undefined) return false
      runsByUser.set(
        userId,
        runs.filter((item) => item.id !== runId),
      )
      emit(userId, { type: 'removed', data: { runIds: [runId] } })
      return true
    },
    subscribe: (userId, listener, onClose) => {
      const entry: Listener = { userId, listener, onClose }
      listeners.add(entry)
      return {
        close: () => {
          listeners.delete(entry)
        },
      }
    },
    connectionCount: (userId) => [...listeners].filter((entry) => entry.userId === userId).length,
    closeUser: (userId) => {
      runsByUser.delete(userId)
      for (const entry of [...listeners]) {
        if (entry.userId === userId && listeners.delete(entry)) entry.onClose()
      }
    },
  }
}
