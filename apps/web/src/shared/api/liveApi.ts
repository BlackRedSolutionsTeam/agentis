import { apiJson } from './http'
import {
  liveClearResultSchema,
  liveDemoResultSchema,
  liveSnapshotSchema,
  type LiveRun,
  type LiveSnapshot,
} from './contract'

export const LIVE_EVENTS_URL = '/api/live/events'

export function fetchLiveSnapshot(signal?: AbortSignal): Promise<LiveSnapshot> {
  return apiJson('/api/live', liveSnapshotSchema, signal === undefined ? {} : { signal })
}

export async function startLiveDemo(): Promise<LiveRun> {
  const result = await apiJson('/api/live/demo', liveDemoResultSchema, {
    method: 'POST',
    json: {},
  })
  return result.run
}

export async function clearFinishedLiveRuns(): Promise<string[]> {
  const result = await apiJson('/api/live/clear', liveClearResultSchema, {
    method: 'POST',
    json: {},
  })
  return result.runIds
}

export async function dismissLiveRun(runId: string): Promise<string[]> {
  const result = await apiJson(
    `/api/live/${encodeURIComponent(runId)}/dismiss`,
    liveClearResultSchema,
    { method: 'POST', json: {} },
  )
  return result.runIds
}

export function openLiveSource(): EventSource {
  return new EventSource(LIVE_EVENTS_URL, { withCredentials: true })
}
