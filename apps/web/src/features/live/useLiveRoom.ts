import { useCallback, useEffect, useReducer, useState } from 'react'
import type { z } from 'zod'
import {
  liveEntryEventSchema,
  liveRemovedEventSchema,
  liveRunHeadSchema,
  liveSnapshotSchema,
  type LiveRun,
} from '@/shared/api/contract'
import { fetchLiveSnapshot, openLiveSource } from '@/shared/api/liveApi'
import { liveReducer, type LiveAction } from './liveState'

export type LiveConnection = 'connecting' | 'live' | 'reconnecting'

const RETRY_MS = [1000, 2000, 5000, 10_000]

function parse<T>(schema: z.ZodType<T>, message: MessageEvent): T | null {
  if (typeof message.data !== 'string') return null
  try {
    const result = schema.safeParse(JSON.parse(message.data))
    return result.success ? result.data : null
  } catch {
    return null
  }
}

export interface LiveRoom {
  runs: LiveRun[]
  connection: LiveConnection
  dispatch: (action: LiveAction) => void
  refresh: () => void
}

export function useLiveRoom(): LiveRoom {
  const [runs, dispatch] = useReducer(liveReducer, [])
  const [connection, setConnection] = useState<LiveConnection>('connecting')

  const refresh = useCallback(() => {
    void fetchLiveSnapshot()
      .then((snapshot) => {
        dispatch({ type: 'snapshot', runs: snapshot.runs })
      })
      .catch(() => undefined)
  }, [])

  useEffect(() => {
    let source: EventSource | null = null
    let attempt = 0
    let retry: ReturnType<typeof setTimeout> | null = null
    let stopped = false

    function open(): void {
      if (stopped) return
      const next = openLiveSource()
      source = next
      next.onopen = () => {
        attempt = 0
        setConnection('live')
      }
      next.onerror = () => {
        setConnection('reconnecting')
        if (next.readyState !== EventSource.CLOSED) return
        next.close()
        const wait = RETRY_MS[Math.min(attempt, RETRY_MS.length - 1)] ?? 10_000
        attempt += 1
        retry = setTimeout(open, wait)
      }
      next.addEventListener('ready', (message) => {
        const snapshot = parse(liveSnapshotSchema, message)
        if (snapshot !== null) dispatch({ type: 'snapshot', runs: snapshot.runs })
        setConnection('live')
      })
      next.addEventListener('run', (message) => {
        const run = parse(liveRunHeadSchema, message)
        if (run !== null) dispatch({ type: 'run', run })
      })
      next.addEventListener('entry', (message) => {
        const event = parse(liveEntryEventSchema, message)
        if (event !== null) dispatch({ type: 'entry', runId: event.runId, entry: event.entry })
      })
      next.addEventListener('removed', (message) => {
        const event = parse(liveRemovedEventSchema, message)
        if (event !== null) dispatch({ type: 'removed', runIds: event.runIds })
      })
    }

    open()
    return () => {
      stopped = true
      if (retry !== null) clearTimeout(retry)
      source?.close()
    }
  }, [])

  return { runs, connection, dispatch, refresh }
}
