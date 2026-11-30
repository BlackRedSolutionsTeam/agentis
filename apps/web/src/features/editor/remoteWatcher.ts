import { remoteEventSchema, type RemoteEvent, type WorkflowHead } from '@/shared/api/contract'

export interface EventSourceLike {
  onopen: ((event: Event) => void) | null
  onerror: ((event: Event) => void) | null
  addEventListener: (type: string, listener: (event: { data: string }) => void) => void
  close: () => void
}

export interface WatcherOptions {
  url: string
  openSource: (url: string) => EventSourceLike
  fetchHead: () => Promise<WorkflowHead>
  onEvent: (event: RemoteEvent) => void
  onDeleted: () => void
  isVisible: () => boolean
  pollMs?: number
  maxErrors?: number
}

export interface Watcher {
  start: () => void
  stop: () => void
}

const DEFAULT_POLL_MS = 10_000
const DEFAULT_MAX_ERRORS = 3

export function parseRemoteEvent(data: string): RemoteEvent | null {
  try {
    const parsed = remoteEventSchema.safeParse(JSON.parse(data))
    return parsed.success ? parsed.data : null
  } catch {
    return null
  }
}

export function createWatcher(options: WatcherOptions): Watcher {
  const pollMs = options.pollMs ?? DEFAULT_POLL_MS
  const maxErrors = options.maxErrors ?? DEFAULT_MAX_ERRORS
  let source: EventSourceLike | null = null
  let errors = 0
  let polling: ReturnType<typeof setInterval> | null = null
  let stopped = true

  function checkHead(): void {
    if (!options.isVisible()) return
    void options
      .fetchHead()
      .then((head) => {
        options.onEvent({
          revision: head.revision,
          updatedAt: head.updatedAt,
          source: head.lastEditSource,
        })
      })
      .catch(() => undefined)
  }

  function startPolling(): void {
    if (polling !== null) return
    polling = setInterval(checkHead, pollMs)
  }

  function stopPolling(): void {
    if (polling !== null) clearInterval(polling)
    polling = null
  }

  function open(): void {
    const next = options.openSource(options.url)
    source = next
    next.onopen = () => {
      const recovered = errors > 0
      errors = 0
      stopPolling()
      if (recovered) checkHead()
    }
    next.onerror = () => {
      errors += 1
      if (errors >= maxErrors) {
        startPolling()
        checkHead()
      }
    }
    next.addEventListener('updated', (message) => {
      const event = parseRemoteEvent(message.data)
      if (event !== null) options.onEvent(event)
    })
    next.addEventListener('deleted', () => {
      options.onDeleted()
    })
  }

  return {
    start: () => {
      if (!stopped) return
      stopped = false
      open()
    },
    stop: () => {
      stopped = true
      stopPolling()
      source?.close()
      source = null
    },
  }
}
