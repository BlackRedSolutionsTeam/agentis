import type { LiveEntry, LiveRun, LiveRunHead } from '@/shared/api/contract'

export type LiveAction =
  | { type: 'snapshot'; runs: LiveRun[] }
  | { type: 'run'; run: LiveRunHead }
  | { type: 'entry'; runId: string; entry: LiveEntry }
  | { type: 'removed'; runIds: string[] }

export const MAX_ENTRIES = 300

function sorted(runs: LiveRun[]): LiveRun[] {
  return [...runs].sort((a, b) => b.startedAt.localeCompare(a.startedAt))
}

export function liveReducer(runs: LiveRun[], action: LiveAction): LiveRun[] {
  switch (action.type) {
    case 'snapshot':
      return sorted(action.runs)
    case 'run': {
      const current = runs.find((run) => run.id === action.run.id)
      if (current === undefined) return sorted([...runs, { ...action.run, entries: [] }])
      return runs.map((run) =>
        run.id === action.run.id ? { ...action.run, entries: run.entries } : run,
      )
    }
    case 'entry':
      return runs.map((run) => {
        if (run.id !== action.runId || run.entries.some((entry) => entry.id === action.entry.id)) {
          return run
        }
        const entries = [...run.entries, action.entry]
        return { ...run, entries: entries.slice(Math.max(0, entries.length - MAX_ENTRIES)) }
      })
    case 'removed':
      return runs.filter((run) => !action.runIds.includes(run.id))
  }
}

export function pickRun(runs: LiveRun[], selected: string | null): LiveRun | undefined {
  return (
    runs.find((run) => run.id === selected) ??
    runs.find((run) => run.status === 'running') ??
    runs[0]
  )
}

export function speakerOf(run: LiveRun): string | null {
  for (let index = run.entries.length - 1; index >= 0; index -= 1) {
    const entry = run.entries[index]
    if (entry?.kind === 'agent' && entry.agent !== null && entry.text.length > 0) {
      const agent = run.agents.find((item) => item.key === entry.agent)
      return agent?.status === 'working' || agent?.status === 'waiting' ? entry.agent : null
    }
  }
  return null
}

export function formatElapsed(fromIso: string, toMs: number): string {
  const seconds = Math.max(0, Math.floor((toMs - Date.parse(fromIso)) / 1000))
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)
  const rest = seconds % 60
  const mm = String(minutes).padStart(2, '0')
  const ss = String(rest).padStart(2, '0')
  return hours > 0 ? `${hours}:${mm}:${ss}` : `${mm}:${ss}`
}
