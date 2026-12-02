import { z } from 'zod'
import { AGENT_COLORS, AGENT_ICONS } from '../types'

export const LIVE_AGENT_STATUSES = ['idle', 'working', 'waiting', 'done', 'failed'] as const
export const LIVE_RUN_STATUSES = ['running', 'done', 'failed', 'cancelled'] as const
export const LIVE_FINISH_STATUSES = ['done', 'failed', 'cancelled'] as const
export const LIVE_ENTRY_KINDS = ['run_started', 'agent', 'note', 'run_finished'] as const

export const liveAgentStatusSchema = z.enum(LIVE_AGENT_STATUSES)
export const liveRunStatusSchema = z.enum(LIVE_RUN_STATUSES)

export type LiveAgentStatus = z.infer<typeof liveAgentStatusSchema>
export type LiveRunStatus = z.infer<typeof liveRunStatusSchema>
export type LiveFinishStatus = (typeof LIVE_FINISH_STATUSES)[number]

const metricValue = z.number().int().min(0).nullable()

export const liveMetricsSchema = z.object({
  durationMs: metricValue,
  tokensIn: metricValue,
  tokensOut: metricValue,
  toolCalls: metricValue,
})

export const liveAgentSchema = z.object({
  key: z.string(),
  name: z.string(),
  color: z.enum(AGENT_COLORS),
  icon: z.enum(AGENT_ICONS),
  role: z.enum(['orchestrator', 'subagent', 'agent']),
  status: liveAgentStatusSchema,
  task: z.string(),
  progress: z.number().int().min(0).max(100).nullable(),
  startedAt: z.string().nullable(),
  updatedAt: z.string().nullable(),
  finishedAt: z.string().nullable(),
  position: z.object({ x: z.number(), y: z.number() }).nullable(),
  step: z.number().int().nullable(),
  metrics: liveMetricsSchema.nullable(),
  instanceOf: z.string().nullable(),
})

export const liveEdgeSchema = z.object({ from: z.string(), to: z.string() })

export const liveEntrySchema = z.object({
  id: z.string(),
  at: z.string(),
  kind: z.enum(LIVE_ENTRY_KINDS),
  agent: z.string().nullable(),
  status: z.union([liveAgentStatusSchema, liveRunStatusSchema]).nullable(),
  text: z.string(),
})

export const liveRunHeadSchema = z.object({
  id: z.string(),
  title: z.string(),
  goal: z.string(),
  workflowId: z.string().nullable(),
  clientName: z.string(),
  demo: z.boolean(),
  status: liveRunStatusSchema,
  summary: z.string(),
  startedAt: z.string(),
  updatedAt: z.string(),
  finishedAt: z.string().nullable(),
  agents: z.array(liveAgentSchema),
  edges: z.array(liveEdgeSchema),
})

export const liveRunSchema = liveRunHeadSchema.extend({ entries: z.array(liveEntrySchema) })

export const liveSnapshotSchema = z.object({ runs: z.array(liveRunSchema) })

export const liveEntryEventSchema = z.object({ runId: z.string(), entry: liveEntrySchema })

export const liveRemovedEventSchema = z.object({ runIds: z.array(z.string()) })

export const liveDemoResultSchema = z.object({ run: liveRunSchema })

export const liveClearResultSchema = z.object({ runIds: z.array(z.string()) })

const nullableTime = z.string().nullable()
const nullableMs = z.number().int().min(0).nullable()

export const liveRunReportAgentSchema = z.object({
  key: z.string(),
  name: z.string(),
  step: z.number().int().nullable(),
  status: liveAgentStatusSchema,
  startedAt: nullableTime,
  finishedAt: nullableTime,
  durationMs: nullableMs,
  waitMs: nullableMs,
  metrics: liveMetricsSchema.nullable(),
})

export const liveRunReportStageSchema = z.object({
  step: z.number().int().nullable(),
  startedAt: nullableTime,
  finishedAt: nullableTime,
  durationMs: nullableMs,
  agents: z.array(z.string()),
})

export const liveRunReportSchema = z.object({
  runId: z.string(),
  title: z.string(),
  status: liveRunStatusSchema,
  startedAt: z.string(),
  finishedAt: nullableTime,
  durationMs: nullableMs,
  agents: z.array(liveRunReportAgentSchema),
  stages: z.array(liveRunReportStageSchema),
  criticalPath: z.object({ agents: z.array(z.string()), durationMs: z.number().int().min(0) }),
  totals: z.object({ tokensIn: nullableMs, tokensOut: nullableMs, toolCalls: nullableMs }),
})

export type LiveMetrics = z.infer<typeof liveMetricsSchema>
export type LiveRunReport = z.infer<typeof liveRunReportSchema>
export type LiveRunReportAgent = z.infer<typeof liveRunReportAgentSchema>
export type LiveRunReportStage = z.infer<typeof liveRunReportStageSchema>
export type LiveAgent = z.infer<typeof liveAgentSchema>
export type LiveEdge = z.infer<typeof liveEdgeSchema>
export type LiveEntry = z.infer<typeof liveEntrySchema>
export type LiveRunHead = z.infer<typeof liveRunHeadSchema>
export type LiveRun = z.infer<typeof liveRunSchema>
export type LiveSnapshot = z.infer<typeof liveSnapshotSchema>
export type LiveEntryEvent = z.infer<typeof liveEntryEventSchema>
export type LiveRemovedEvent = z.infer<typeof liveRemovedEventSchema>
