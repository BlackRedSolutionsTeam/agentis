import type { Workspace } from '@agentis/core'

export type SaveStatus = 'idle' | 'pending' | 'saving' | 'saved' | 'error' | 'conflict'

export interface AutosaveOptions {
  save: (workspace: Workspace) => Promise<void>
  debounceMs?: number
  maxWaitMs?: number
  retryDelaysMs?: readonly number[]
  now?: () => number
  isConflict?: (cause: unknown) => boolean
  isPermanent?: (cause: unknown) => boolean
}

export interface AutosaveSnapshot {
  status: SaveStatus
  error: Error | null
  savedAt: number | null
}

export interface Autosave {
  schedule: (workspace: Workspace) => void
  flush: () => Promise<void>
  cancel: () => void
  resume: () => void
  peekPending: () => Workspace | null
  dispose: () => void
  getSnapshot: () => AutosaveSnapshot
  subscribe: (listener: (snapshot: AutosaveSnapshot) => void) => () => void
}

const DEFAULT_RETRY_DELAYS = [1000, 2000, 5000, 10000] as const

function toError(cause: unknown): Error {
  return cause instanceof Error ? cause : new Error(String(cause))
}

export function hasUnsavedWork(autosave: Pick<Autosave, 'getSnapshot' | 'peekPending'>): boolean {
  const { status } = autosave.getSnapshot()
  if (status === 'error' || status === 'pending' || status === 'conflict') return true
  return status === 'saving' && autosave.peekPending() !== null
}

export function createAutosave(options: AutosaveOptions): Autosave {
  const debounceMs = options.debounceMs ?? 800
  const maxWaitMs = options.maxWaitMs ?? 5000
  const retryDelays = options.retryDelaysMs ?? DEFAULT_RETRY_DELAYS
  const now = options.now ?? Date.now
  const isConflict = options.isConflict ?? (() => false)
  const isPermanent = options.isPermanent ?? (() => false)

  let pending: Workspace | null = null
  let firstPendingAt: number | null = null
  let inFlight: Promise<void> | null = null
  let timer: ReturnType<typeof setTimeout> | null = null
  let retryIndex = 0
  let disposed = false
  let conflicted = false
  let savedAt: number | null = null
  let snapshot: AutosaveSnapshot = { status: 'idle', error: null, savedAt: null }
  const listeners = new Set<(value: AutosaveSnapshot) => void>()

  function setSnapshot(status: SaveStatus, error: Error | null = null): void {
    snapshot = { status, error, savedAt }
    listeners.forEach((listener) => {
      listener(snapshot)
    })
  }

  function clearTimer(): void {
    if (timer !== null) clearTimeout(timer)
    timer = null
  }

  function arm(delay: number): void {
    clearTimer()
    timer = setTimeout(() => {
      timer = null
      void run()
    }, delay)
  }

  function armDebounce(): void {
    const started = firstPendingAt ?? now()
    const remaining = Math.max(0, maxWaitMs - (now() - started))
    arm(Math.min(debounceMs, remaining))
  }

  function onSuccess(): void {
    retryIndex = 0
    savedAt = now()
    if (pending === null) {
      setSnapshot('saved')
      return
    }
    if (disposed) return
    firstPendingAt = now()
    setSnapshot('pending')
    armDebounce()
  }

  function onFailure(document: Workspace, cause: unknown): void {
    pending = pending ?? document
    if (isConflict(cause)) {
      conflicted = true
      clearTimer()
      setSnapshot('conflict', toError(cause))
      return
    }
    if (isPermanent(cause)) {
      clearTimer()
      setSnapshot('error', toError(cause))
      return
    }
    const delay =
      retryDelays[Math.min(retryIndex, retryDelays.length - 1)] ?? DEFAULT_RETRY_DELAYS[0]
    retryIndex += 1
    setSnapshot('error', toError(cause))
    if (!disposed) arm(delay)
  }

  function run(): Promise<void> {
    if (conflicted || inFlight !== null || pending === null) return inFlight ?? Promise.resolve()
    const document = pending
    pending = null
    firstPendingAt = null
    setSnapshot('saving')
    const task = options
      .save(document)
      .then(onSuccess, (cause: unknown) => {
        onFailure(document, cause)
      })
      .finally(() => {
        inFlight = null
      })
    inFlight = task
    return task
  }

  async function flush(): Promise<void> {
    clearTimer()
    while (inFlight !== null || pending !== null) {
      if (inFlight !== null) {
        await inFlight
        clearTimer()
        continue
      }
      await run()
      if (snapshot.status === 'error' || conflicted) return
    }
  }

  return {
    schedule: (workspace) => {
      if (disposed) return
      pending = workspace
      firstPendingAt ??= now()
      retryIndex = 0
      if (conflicted) return
      if (inFlight === null) {
        setSnapshot('pending')
        armDebounce()
      }
    },
    flush,
    cancel: () => {
      clearTimer()
      pending = null
      firstPendingAt = null
      retryIndex = 0
      conflicted = false
      if (inFlight === null) setSnapshot('idle')
    },
    resume: () => {
      if (!conflicted) return
      conflicted = false
      retryIndex = 0
      if (pending === null) {
        setSnapshot('idle')
        return
      }
      firstPendingAt = now()
      setSnapshot('pending')
      armDebounce()
    },
    peekPending: () => pending,
    dispose: () => {
      disposed = true
      clearTimer()
      listeners.clear()
    },
    getSnapshot: () => snapshot,
    subscribe: (listener) => {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
  }
}
