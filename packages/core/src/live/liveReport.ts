import type {
  LiveAgent,
  LiveMetrics,
  LiveRun,
  LiveRunReport,
  LiveRunReportAgent,
  LiveRunReportStage,
} from '../contract/live'

function timeOf(value: string | null): number | null {
  if (value === null) return null
  const parsed = Date.parse(value)
  return Number.isNaN(parsed) ? null : parsed
}

function span(start: string | null, end: string | null): number | null {
  const from = timeOf(start)
  const to = timeOf(end)
  if (from === null || to === null) return null
  return Math.max(0, to - from)
}

function agentDuration(agent: LiveAgent): number | null {
  return agent.metrics?.durationMs ?? span(agent.startedAt, agent.finishedAt)
}

function latest(values: readonly (string | null)[]): string | null {
  let best: string | null = null
  let bestTime = -Infinity
  for (const value of values) {
    const time = timeOf(value)
    if (time !== null && time > bestTime) {
      best = value
      bestTime = time
    }
  }
  return best
}

function earliest(values: readonly (string | null)[]): string | null {
  let best: string | null = null
  let bestTime = Infinity
  for (const value of values) {
    const time = timeOf(value)
    if (time !== null && time < bestTime) {
      best = value
      bestTime = time
    }
  }
  return best
}

function stageOrder(a: number | null, b: number | null): number {
  if (a === b) return 0
  if (a === null) return 1
  if (b === null) return -1
  return a - b
}

function stagesOf(agents: readonly LiveAgent[]): LiveRunReportStage[] {
  const groups = new Map<number | null, LiveAgent[]>()
  for (const agent of agents) {
    if (agent.role === 'orchestrator') continue
    const members = groups.get(agent.step) ?? []
    members.push(agent)
    groups.set(agent.step, members)
  }
  return [...groups.entries()]
    .sort(([a], [b]) => stageOrder(a, b))
    .map(([step, members]) => {
      const startedAt = earliest(members.map((agent) => agent.startedAt))
      const finishedAt = latest(members.map((agent) => agent.finishedAt))
      return {
        step,
        startedAt,
        finishedAt,
        durationMs: span(startedAt, finishedAt),
        agents: members.map((agent) => agent.key),
      }
    })
}

function waitOf(
  agent: LiveAgent,
  run: LiveRun,
  stages: readonly LiveRunReportStage[],
): number | null {
  const started = timeOf(agent.startedAt)
  if (started === null) return null
  const step = agent.step
  const previous =
    step === null || agent.role === 'orchestrator'
      ? undefined
      : [...stages].reverse().find((stage) => stage.step !== null && stage.step < step)
  const reference = timeOf(previous?.finishedAt ?? null) ?? timeOf(run.startedAt)
  if (reference === null) return null
  return Math.max(0, started - reference)
}

function sumOf(agents: readonly LiveAgent[], key: keyof LiveMetrics): number | null {
  const values = agents
    .map((agent) => agent.metrics?.[key] ?? null)
    .filter((value): value is number => value !== null)
  return values.length === 0 ? null : values.reduce((total, value) => total + value, 0)
}

function criticalPathOf(
  stages: readonly LiveRunReportStage[],
  agents: readonly LiveRunReportAgent[],
): LiveRunReport['criticalPath'] {
  const durations = new Map(agents.map((agent) => [agent.key, agent.durationMs]))
  const path: string[] = []
  let total = 0
  for (const stage of stages) {
    if (stage.step === null) continue
    let best: { key: string; duration: number } | null = null
    for (const key of stage.agents) {
      const duration = durations.get(key) ?? null
      if (duration !== null && (best === null || duration > best.duration)) {
        best = { key, duration }
      }
    }
    if (best === null) continue
    path.push(best.key)
    total += best.duration
  }
  return { agents: path, durationMs: total }
}

export function liveRunReport(run: LiveRun): LiveRunReport {
  const stages = stagesOf(run.agents)
  const agents: LiveRunReportAgent[] = run.agents.map((agent) => ({
    key: agent.key,
    name: agent.name,
    step: agent.step,
    status: agent.status,
    startedAt: agent.startedAt,
    finishedAt: agent.finishedAt,
    durationMs: agentDuration(agent),
    waitMs: waitOf(agent, run, stages),
    metrics: agent.metrics,
  }))
  return {
    runId: run.id,
    title: run.title,
    status: run.status,
    startedAt: run.startedAt,
    finishedAt: run.finishedAt,
    durationMs: span(run.startedAt, run.finishedAt),
    agents,
    stages,
    criticalPath: criticalPathOf(stages, agents),
    totals: {
      tokensIn: sumOf(run.agents, 'tokensIn'),
      tokensOut: sumOf(run.agents, 'tokensOut'),
      toolCalls: sumOf(run.agents, 'toolCalls'),
    },
  }
}
