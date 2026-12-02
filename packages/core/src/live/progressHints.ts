import type { LiveAgent, LiveRun } from '../contract/live'

export const PROGRESS_HINT_LIMITS = {
  jumpFrom: 20,
  jumpTo: 90,
  maxListed: 8,
} as const

function isJump(before: LiveAgent, after: LiveAgent): boolean {
  if (before.status !== 'working') return false
  const from = before.progress ?? 0
  if (from > PROGRESS_HINT_LIMITS.jumpFrom) return false
  const reachedEnd = after.status === 'done' || (after.progress ?? 0) >= PROGRESS_HINT_LIMITS.jumpTo
  return reachedEnd
}

function isSilent(before: LiveAgent | undefined, after: LiveAgent): boolean {
  return after.status === 'working' && after.progress === null && before?.status !== 'working'
}

function listed(keys: readonly string[]): string {
  const shown = keys.slice(0, PROGRESS_HINT_LIMITS.maxListed).join(', ')
  const more = keys.length - PROGRESS_HINT_LIMITS.maxListed
  return more > 0 ? `${shown} and ${more} more` : shown
}

export function progressHint(before: LiveRun, after: LiveRun): string {
  const previous = new Map(before.agents.map((agent) => [agent.key, agent]))
  const jumped: string[] = []
  const silent: string[] = []
  for (const agent of after.agents) {
    const old = previous.get(agent.key)
    if (old !== undefined && isJump(old, agent)) jumped.push(agent.key)
    else if (isSilent(old, agent)) silent.push(agent.key)
  }
  const parts: string[] = []
  if (jumped.length > 0) {
    parts.push(
      `${listed(jumped)} went from ${PROGRESS_HINT_LIMITS.jumpFrom}% or less straight to the end, so the user saw no progress. From now on report progress after EVERY file or item an agent touches: count the total (files, items, steps) at the start, then send live_report after each one with progress = done / total * 100 and a task saying where it is (e.g. "Revisando 21 de 52: src/app.ts", progress 40). In the prompt of each sub-agent, ask it to do exactly that, and pass runId to get_agent_bundle so its prompt carries the instructions.`,
    )
  }
  if (silent.length > 0) {
    parts.push(
      `${listed(silent)} started without progress. Send progress (0-100) with every report and raise it after every file or item touched.`,
    )
  }
  return parts.length === 0 ? '' : ` ${parts.join(' ')}`
}
