import type {
  LiveAgent,
  LiveAgentStatus,
  LiveEdge,
  LiveEntry,
  LiveFinishStatus,
  LiveMetrics,
  LiveRun,
} from '../contract/live'
import { analyzeDelegations, type DelegationAnalysis } from '../delegation'
import { err, ok, type Result } from '../result'
import { planTeam } from '../team-skill/plan'
import {
  AGENT_COLORS,
  type AgentColor,
  type AgentIcon,
  type AgentRole,
  type Position,
  type Workspace,
} from '../types'

export const LIVE_LIMITS = {
  runsPerUser: 20,
  activeRunsPerUser: 8,
  entriesPerRun: 300,
  agentsPerRun: 40,
  titleChars: 120,
  goalChars: 600,
  textChars: 600,
  agentRefChars: 80,
  staleAfterMs: 24 * 60 * 60 * 1000,
} as const

export interface LiveTeamAgent {
  key: string
  name: string
  color: AgentColor
  icon: AgentIcon
  role: AgentRole
  position?: Position | null
  step?: number | null
}

export interface LiveTeam {
  agents: LiveTeamAgent[]
  edges: LiveEdge[]
}

export interface LiveStamp {
  entryId: string
  now: string
}

export interface StartLiveRunInput {
  id: string
  title: string
  goal: string
  workflowId: string | null
  clientName: string
  demo: boolean
  team: LiveTeam | null
}

export interface LiveReport {
  agent?: string | undefined
  status?: LiveAgentStatus | undefined
  task?: string | undefined
  progress?: number | undefined
  note?: string | undefined
  metrics?: LiveReportMetrics | undefined
}

export interface LiveReportMetrics {
  durationMs?: number | undefined
  tokensIn?: number | undefined
  tokensOut?: number | undefined
  toolCalls?: number | undefined
}

export interface LiveFinish {
  status: LiveFinishStatus
  summary: string
}

export type LiveError =
  | { code: 'run_finished'; message: string }
  | { code: 'unknown_agent'; message: string; candidates: string[]; suggestion: string | null }
  | { code: 'agent_limit'; message: string }
  | { code: 'empty_report'; message: string }

export interface LiveChange {
  run: LiveRun
  entry: LiveEntry
}

export interface LiveBatchChange {
  run: LiveRun
  entries: LiveEntry[]
}

function clip(text: string, max: number): string {
  const clean = text.replace(/\s+/g, ' ').trim()
  return clean.length <= max ? clean : `${clean.slice(0, max - 1)}…`
}

function normalized(text: string): string {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase()
}

function entryStep(analysis: DelegationAnalysis, agentId: string | undefined): number | null {
  if (agentId === undefined) return null
  for (const root of analysis.roots) {
    const step = analysis.steps.get(root)?.get(agentId)
    if (step !== undefined) return step
  }
  return null
}

export function liveTeamOf(workspace: Workspace): LiveTeam {
  const plan = planTeam(workspace)
  const analysis = analyzeDelegations(workspace)
  const agents = plan.agents.map((planned, index) => {
    const source = workspace.agents[index]
    return {
      step: entryStep(analysis, source?.id),
      key: planned.slug,
      name: planned.name.length > 0 ? planned.name : planned.slug,
      color: source?.color ?? 'cyan',
      icon: source?.icon ?? 'bot',
      role: planned.role,
      position: source === undefined ? null : { x: source.position.x, y: source.position.y },
    }
  })
  const edges = plan.agents.flatMap((planned) =>
    planned.delegates.map((target) => ({ from: planned.slug, to: target })),
  )
  return { agents, edges }
}

function idleAgent(agent: LiveTeamAgent): LiveAgent {
  return {
    ...agent,
    position: agent.position ?? null,
    step: agent.step ?? null,
    metrics: null,
    status: 'idle',
    task: '',
    progress: null,
    startedAt: null,
    updatedAt: null,
    finishedAt: null,
  }
}

function withEntry(run: LiveRun, entry: LiveEntry): LiveRun {
  const entries = [...run.entries, entry]
  const overflow = entries.length - LIVE_LIMITS.entriesPerRun
  return { ...run, entries: overflow > 0 ? entries.slice(overflow) : entries }
}

export function startLiveRun(input: StartLiveRunInput, stamp: LiveStamp): LiveChange {
  const title = clip(input.title, LIVE_LIMITS.titleChars)
  const goal = clip(input.goal, LIVE_LIMITS.goalChars)
  const entry: LiveEntry = {
    id: stamp.entryId,
    at: stamp.now,
    kind: 'run_started',
    agent: null,
    status: 'running',
    text: goal.length > 0 ? goal : title,
  }
  const run: LiveRun = {
    id: input.id,
    title: title.length > 0 ? title : 'Execução sem título',
    goal,
    workflowId: input.workflowId,
    clientName: clip(input.clientName, LIVE_LIMITS.agentRefChars),
    demo: input.demo,
    status: 'running',
    summary: '',
    startedAt: stamp.now,
    updatedAt: stamp.now,
    finishedAt: null,
    agents: (input.team?.agents ?? []).slice(0, LIVE_LIMITS.agentsPerRun).map(idleAgent),
    edges: input.team?.edges ?? [],
    entries: [entry],
  }
  return { run, entry }
}

export function findLiveAgent(run: LiveRun, ref: string): LiveAgent | undefined {
  const wanted = normalized(ref)
  return (
    run.agents.find((agent) => normalized(agent.key) === wanted) ??
    run.agents.find((agent) => normalized(agent.name) === wanted)
  )
}

function keyFor(ref: string, run: LiveRun): string {
  const base =
    normalized(ref)
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'agente'
  let key = base
  let suffix = 2
  while (run.agents.some((agent) => agent.key === key)) {
    key = `${base}-${suffix}`
    suffix += 1
  }
  return key
}

function adHocAgent(ref: string, run: LiveRun): LiveAgent {
  const color = AGENT_COLORS[run.agents.length % AGENT_COLORS.length] ?? 'cyan'
  return idleAgent({
    key: keyFor(ref, run),
    name: clip(ref, LIVE_LIMITS.agentRefChars),
    color,
    icon: 'bot',
    role: 'agent',
  })
}

const PART_WORDS = new Set(['parte', 'part', 'lote', 'batch', 'rodada'])

function meaningfulWords(text: string): string[] {
  return normalized(text)
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length >= 3 && !/^\d+$/.test(word) && !PART_WORDS.has(word))
}

export function suggestLiveAgent(run: LiveRun, ref: string): string | null {
  const wanted = meaningfulWords(ref)
  if (wanted.length === 0) return null
  const matches = run.agents.filter((agent) => {
    const own = [...meaningfulWords(agent.key), ...meaningfulWords(agent.name)]
    return wanted.every((word) => own.some((item) => item.startsWith(word)))
  })
  return matches.length === 1 ? (matches[0]?.key ?? null) : null
}

function resolveAgent(
  run: LiveRun,
  ref: string,
): Result<{ agent: LiveAgent; added: boolean }, LiveError> {
  const found = findLiveAgent(run, ref)
  if (found !== undefined) return ok({ agent: found, added: false })
  if (run.workflowId !== null && run.agents.length > 0) {
    return err({
      code: 'unknown_agent',
      message: `No agent "${ref}" in this team.`,
      candidates: run.agents.map((agent) => agent.key),
      suggestion: suggestLiveAgent(run, ref),
    })
  }
  if (run.agents.length >= LIVE_LIMITS.agentsPerRun) {
    return err({
      code: 'agent_limit',
      message: `A run holds at most ${LIVE_LIMITS.agentsPerRun} agents.`,
    })
  }
  return ok({ agent: adHocAgent(ref, run), added: true })
}

function clampProgress(progress: number): number {
  return Math.min(100, Math.max(0, Math.round(progress)))
}

const METRIC_KEYS = ['durationMs', 'tokensIn', 'tokensOut', 'toolCalls'] as const

function nextMetrics(
  current: LiveMetrics | null,
  reported: LiveReportMetrics | undefined,
): LiveMetrics | null {
  if (reported === undefined) return current
  const next: LiveMetrics = current ?? {
    durationMs: null,
    tokensIn: null,
    tokensOut: null,
    toolCalls: null,
  }
  let changed = false
  const merged = { ...next }
  for (const key of METRIC_KEYS) {
    const value = reported[key]
    if (value === undefined || !Number.isFinite(value)) continue
    merged[key] = Math.max(0, Math.round(value))
    changed = true
  }
  return changed ? merged : current
}

const STARTS: ReadonlySet<LiveAgentStatus> = new Set(['working', 'done', 'failed'])

function nextAgent(agent: LiveAgent, report: LiveReport, now: string): LiveAgent {
  const status = report.status ?? (agent.status === 'idle' ? 'working' : agent.status)
  const task = report.task === undefined ? agent.task : clip(report.task, LIVE_LIMITS.textChars)
  const finished = status === 'done' || status === 'failed'
  const progress =
    status === 'done'
      ? 100
      : report.progress === undefined
        ? agent.progress
        : clampProgress(report.progress)
  return {
    ...agent,
    status,
    task,
    progress,
    startedAt: agent.startedAt ?? (STARTS.has(status) ? now : null),
    updatedAt: now,
    finishedAt: finished ? (agent.finishedAt ?? now) : null,
    metrics: nextMetrics(agent.metrics, report.metrics),
  }
}

function agentEntryText(agent: LiveAgent, report: LiveReport): string {
  if (report.note !== undefined && report.note.trim().length > 0) {
    return clip(report.note, LIVE_LIMITS.textChars)
  }
  if (report.task !== undefined && report.task.trim().length > 0) return agent.task
  return ''
}

export function applyLiveReport(
  run: LiveRun,
  report: LiveReport,
  stamp: LiveStamp,
): Result<LiveChange, LiveError> {
  if (run.status !== 'running') {
    return err({ code: 'run_finished', message: 'This run already finished.' })
  }
  const hasNote = report.note !== undefined && report.note.trim().length > 0
  if (report.agent === undefined || report.agent.trim().length === 0) {
    if (!hasNote) {
      return err({
        code: 'empty_report',
        message: 'Send an agent with its status or task, or a note.',
      })
    }
    const entry: LiveEntry = {
      id: stamp.entryId,
      at: stamp.now,
      kind: 'note',
      agent: null,
      status: null,
      text: clip(report.note ?? '', LIVE_LIMITS.textChars),
    }
    return ok({ run: withEntry({ ...run, updatedAt: stamp.now }, entry), entry })
  }
  const resolved = resolveAgent(run, clip(report.agent, LIVE_LIMITS.agentRefChars))
  if (!resolved.ok) return resolved
  const updated = nextAgent(resolved.value.agent, report, stamp.now)
  const agents = resolved.value.added
    ? [...run.agents, updated]
    : run.agents.map((agent) => (agent.key === updated.key ? updated : agent))
  const entry: LiveEntry = {
    id: stamp.entryId,
    at: stamp.now,
    kind: 'agent',
    agent: updated.key,
    status: updated.status,
    text: agentEntryText(updated, report),
  }
  return ok({ run: withEntry({ ...run, agents, updatedAt: stamp.now }, entry), entry })
}

export function applyLiveReports(
  run: LiveRun,
  reports: LiveReport[],
  nextStamp: () => LiveStamp,
): Result<LiveBatchChange, LiveError> {
  if (reports.length === 0) {
    return err({
      code: 'empty_report',
      message: 'Send an agent with its status or task, or a note.',
    })
  }
  let current = run
  const entries: LiveEntry[] = []
  for (const report of reports) {
    const result = applyLiveReport(current, report, nextStamp())
    if (!result.ok) return result
    current = result.value.run
    entries.push(result.value.entry)
  }
  return ok({ run: current, entries })
}

export function unfinishedLiveAgents(run: LiveRun): LiveAgent[] {
  return run.agents.filter((agent) => agent.status !== 'done' && agent.status !== 'failed')
}

function settledStatus(status: LiveAgentStatus, finish: LiveFinishStatus): LiveAgentStatus {
  if (status !== 'working' && status !== 'waiting') return status
  if (finish === 'done') return 'done'
  if (finish === 'failed') return 'failed'
  return 'idle'
}

export function finishLiveRun(
  run: LiveRun,
  finish: LiveFinish,
  stamp: LiveStamp,
): Result<LiveChange, LiveError> {
  if (run.status !== 'running') {
    return err({ code: 'run_finished', message: 'This run already finished.' })
  }
  const summary = clip(finish.summary, LIVE_LIMITS.goalChars)
  const agents = run.agents.map((agent) => {
    const status = settledStatus(agent.status, finish.status)
    if (status === agent.status) return agent
    return {
      ...agent,
      status,
      progress: status === 'done' ? 100 : agent.progress,
      updatedAt: stamp.now,
      finishedAt: status === 'idle' ? null : stamp.now,
    }
  })
  const entry: LiveEntry = {
    id: stamp.entryId,
    at: stamp.now,
    kind: 'run_finished',
    agent: null,
    status: finish.status,
    text: summary,
  }
  return ok({
    run: withEntry(
      {
        ...run,
        agents,
        status: finish.status,
        summary,
        updatedAt: stamp.now,
        finishedAt: stamp.now,
      },
      entry,
    ),
    entry,
  })
}

export function liveRunProgress(run: Pick<LiveRun, 'agents' | 'status'>): number {
  if (run.status === 'done') return 100
  const active = run.agents.filter((agent) => agent.status !== 'idle')
  if (active.length === 0) return 0
  const total = active.reduce((sum, agent) => {
    if (agent.status === 'done') return sum + 100
    return sum + (agent.progress ?? 0)
  }, 0)
  return Math.round(total / Math.max(active.length, run.agents.length))
}
