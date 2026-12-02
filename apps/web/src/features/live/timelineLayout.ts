import type { LiveAgentStatus, LiveRunReport, LiveRunReportAgent } from '@/shared/api/contract'
import { AGENT_STATUS_LABEL } from './liveLabels'

const MIN_BAR_PCT = 1.2
const TICKS = 4

const NUMBER = new Intl.NumberFormat('pt-BR')
const DECIMAL = new Intl.NumberFormat('pt-BR', {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
})

export function formatDuration(ms: number): string {
  const value = Math.max(0, Math.round(ms))
  if (value < 1000) return `${NUMBER.format(value)} ms`
  if (value < 10_000) return `${DECIMAL.format(value / 1000)} s`
  if (value < 60_000) return `${NUMBER.format(Math.round(value / 1000))} s`
  const totalSeconds = Math.round(value / 1000)
  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const seconds = totalSeconds % 60
  if (hours > 0) return minutes === 0 ? `${hours} h` : `${hours} h ${minutes} min`
  return seconds === 0 ? `${minutes} min` : `${minutes} min ${seconds} s`
}

export function formatCount(value: number): string {
  return NUMBER.format(value)
}

function offsetFormat(ms: number): string {
  return ms === 0 ? '0 s' : `+${formatDuration(ms)}`
}

export interface TimelineBar {
  key: string
  name: string
  status: LiveAgentStatus
  critical: boolean
  hasTime: boolean
  leftPct: number
  widthPct: number
  waitLeftPct: number
  waitWidthPct: number
  durationLabel: string | null
  waitLabel: string | null
  rangeLabel: string | null
  metricsLabel: string | null
  ariaLabel: string
}

export interface TimelineStage {
  id: string
  title: string
  durationLabel: string | null
  bars: TimelineBar[]
}

export interface TimelineTick {
  pct: number
  label: string
}

export interface TimelineLayout {
  hasTime: boolean
  totalLabel: string | null
  criticalLabel: string | null
  criticalNames: string[]
  totalsLabel: string | null
  ticks: TimelineTick[]
  stages: TimelineStage[]
}

function toTime(value: string | null): number | null {
  if (value === null) return null
  const parsed = Date.parse(value)
  return Number.isNaN(parsed) ? null : parsed
}

function metricsLabelOf(metrics: LiveRunReportAgent['metrics']): string | null {
  if (metrics === null) return null
  const parts: string[] = []
  if (metrics.tokensIn !== null) parts.push(`${formatCount(metrics.tokensIn)} tokens de entrada`)
  if (metrics.tokensOut !== null) parts.push(`${formatCount(metrics.tokensOut)} tokens de saída`)
  if (metrics.toolCalls !== null) {
    parts.push(
      metrics.toolCalls === 1
        ? '1 chamada de ferramenta'
        : `${formatCount(metrics.toolCalls)} chamadas de ferramenta`,
    )
  }
  return parts.length === 0 ? null : parts.join(' · ')
}

function clampPct(value: number): number {
  return Math.min(100, Math.max(0, value))
}

function stageTitle(step: number | null): string {
  return step === null ? 'Sem etapa' : `Etapa ${step}`
}

interface Placed {
  startMs: number
  durationMs: number
}

function placeAgent(agent: LiveRunReportAgent, origin: number): Placed | null {
  const started = toTime(agent.startedAt)
  if (started === null || agent.durationMs === null) return null
  return { startMs: Math.max(0, started - origin), durationMs: agent.durationMs }
}

function barOf(
  agent: LiveRunReportAgent,
  item: Placed | undefined,
  total: number,
  isCritical: boolean,
): TimelineBar {
  const status = AGENT_STATUS_LABEL[agent.status]
  const metricsLabel = metricsLabelOf(agent.metrics)
  if (item === undefined || total <= 0) {
    return {
      key: agent.key,
      name: agent.name,
      status: agent.status,
      critical: false,
      hasTime: false,
      leftPct: 0,
      widthPct: 0,
      waitLeftPct: 0,
      waitWidthPct: 0,
      durationLabel: null,
      waitLabel: null,
      rangeLabel: null,
      metricsLabel,
      ariaLabel: `${agent.name}, ${status}, sem tempo registrado${metricsLabel === null ? '' : `, ${metricsLabel}`}`,
    }
  }
  const leftPct = clampPct((item.startMs / total) * 100)
  const widthPct = Math.min(100 - leftPct, Math.max(MIN_BAR_PCT, (item.durationMs / total) * 100))
  const wait = agent.waitMs !== null && agent.waitMs > 0 ? Math.min(agent.waitMs, item.startMs) : 0
  const waitWidthPct = clampPct((wait / total) * 100)
  const waitLeftPct = clampPct(leftPct - waitWidthPct)
  const durationLabel = formatDuration(item.durationMs)
  const waitLabel = wait > 0 ? formatDuration(wait) : null
  const endMs = item.startMs + item.durationMs
  const spoken = [
    `${agent.name}, ${status}`,
    `início ${offsetFormat(item.startMs)}`,
    `fim ${offsetFormat(endMs)}`,
    `duração ${durationLabel}`,
    waitLabel === null ? null : `esperou ${waitLabel} pela etapa anterior`,
    isCritical ? 'no caminho crítico' : null,
    metricsLabel,
  ].filter((part): part is string => part !== null)
  return {
    key: agent.key,
    name: agent.name,
    status: agent.status,
    critical: isCritical,
    hasTime: true,
    leftPct,
    widthPct,
    waitLeftPct,
    waitWidthPct,
    durationLabel,
    waitLabel,
    rangeLabel: `${offsetFormat(item.startMs)} → ${offsetFormat(endMs)}`,
    metricsLabel,
    ariaLabel: spoken.join(', '),
  }
}

export function timelineLayout(report: LiveRunReport): TimelineLayout {
  const origin = toTime(report.startedAt) ?? 0
  const placed = new Map<string, Placed>()
  for (const agent of report.agents) {
    const item = placeAgent(agent, origin)
    if (item !== null) placed.set(agent.key, item)
  }
  let total = report.durationMs ?? 0
  for (const item of placed.values()) total = Math.max(total, item.startMs + item.durationMs)
  const hasTime = placed.size > 0 && total > 0
  const critical = new Set(report.criticalPath.agents)
  const byKey = new Map(report.agents.map((agent) => [agent.key, agent]))

  const stages: TimelineStage[] = report.stages.map((stage) => ({
    id: stage.step === null ? 'sem-etapa' : `etapa-${stage.step}`,
    title: stageTitle(stage.step),
    durationLabel: stage.durationMs === null ? null : formatDuration(stage.durationMs),
    bars: stage.agents.flatMap((key) => {
      const agent = byKey.get(key)
      if (agent === undefined) return []
      return [barOf(agent, placed.get(key), total, critical.has(key))]
    }),
  }))

  const totals = report.totals
  const totalParts: string[] = []
  if (totals.tokensIn !== null) totalParts.push(`${formatCount(totals.tokensIn)} tokens de entrada`)
  if (totals.tokensOut !== null) totalParts.push(`${formatCount(totals.tokensOut)} tokens de saída`)
  if (totals.toolCalls !== null) {
    totalParts.push(
      `${formatCount(totals.toolCalls)} ${totals.toolCalls === 1 ? 'chamada' : 'chamadas'} de ferramenta`,
    )
  }

  const criticalNames = report.criticalPath.agents.map((key) => byKey.get(key)?.name ?? key)
  return {
    hasTime,
    totalLabel: hasTime ? formatDuration(total) : null,
    criticalLabel:
      criticalNames.length === 0 ? null : formatDuration(report.criticalPath.durationMs),
    criticalNames,
    totalsLabel: totalParts.length === 0 ? null : totalParts.join(' · '),
    ticks: hasTime
      ? Array.from({ length: TICKS + 1 }, (_, index) => ({
          pct: (index / TICKS) * 100,
          label: index === 0 ? '0 s' : formatDuration((total * index) / TICKS),
        }))
      : [],
    stages,
  }
}
