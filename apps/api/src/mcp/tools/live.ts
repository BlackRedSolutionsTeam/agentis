import {
  LIVE_LIMITS,
  liveRunProgress,
  progressHint,
  liveRunReport,
  liveTeamOf,
  unfinishedLiveAgents,
  type LiveReport,
  type LiveTeam,
} from '@agentis/core'
import { LIVE_FINISH_STATUSES, type LiveRun } from '@agentis/core/contract'
import type { McpServer } from '@modelcontextprotocol/server'
import { z } from 'zod'
import type { LiveHubError } from '../../live/hub'
import type { McpContext } from '../context'
import { failure, runTool, success } from '../toolKit'

const runIdSchema = z.uuid().describe('Id of the live run, as returned by live_start.')

const agentStatusSchema = z
  .enum(['working', 'waiting', 'done', 'failed'])
  .describe('working: busy now; waiting: blocked on someone; done: finished its part; failed.')

const runShape = z.object({
  runId: z.string(),
  status: z.string(),
  progress: z.number(),
  agents: z.array(z.object({ key: z.string(), name: z.string(), status: z.string() })),
})

function runView(run: LiveRun) {
  return {
    runId: run.id,
    status: run.status,
    progress: liveRunProgress(run),
    agents: run.agents.map((agent) => ({
      key: agent.key,
      name: agent.name,
      status: agent.status,
    })),
  }
}

function describeError(error: LiveHubError): string {
  if (error.code === 'unknown_agent') {
    const hint =
      error.suggestion === null
        ? ''
        : ` Did you mean "${error.suggestion}"? An agent whose work you split into parts is still reported under its own slug, with progress per part.`
    return `${error.message}${hint} Use one of these agent slugs: ${error.candidates.join(', ')}. For a second copy of one of them running at the same time, use <slug>#<n> with n from 2 to 99 (e.g. "${error.candidates[0] ?? 'juiz'}#2"). Nothing was recorded.`
  }
  if (error.code === 'run_finished') {
    return 'This run already finished. Start a new one with live_start if there is more work.'
  }
  return error.message
}

const MAX_LISTED = 12

function noteReminder(run: LiveRun): string {
  const pending = unfinishedLiveAgents(run)
  if (pending.length === 0) return ''
  const listed = pending
    .slice(0, MAX_LISTED)
    .map((agent) => `${agent.key} (${agent.status})`)
    .join(', ')
  const more = pending.length > MAX_LISTED ? ` and ${pending.length - MAX_LISTED} more` : ''
  return ` A note changes no agent on the page. Not finished yet: ${listed}${more}. When agents start or finish, report them with agents: [{ agent, status, task }] in one call.`
}

const metricSchema = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER).optional()

const metricsSchema = z
  .object({
    durationMs: metricSchema.describe('How long the agent worked, in milliseconds.'),
    tokensIn: metricSchema.describe('Input tokens the agent used.'),
    tokensOut: metricSchema.describe('Output tokens the agent produced.'),
    toolCalls: metricSchema.describe('How many tool calls the agent made.'),
  })
  .optional()
  .describe(
    'Numbers of the agent run, sent when it finishes (done or failed) if you know them. The last value sent wins per field.',
  )

const reportItemSchema = z.object({
  agent: z
    .string()
    .trim()
    .min(1)
    .max(LIVE_LIMITS.agentRefChars)
    .describe('Agent slug or name, or <slug>#<n> (n from 2 to 99) for another instance of it.'),
  status: agentStatusSchema.optional(),
  task: z.string().trim().max(LIVE_LIMITS.textChars).optional(),
  progress: z.number().min(0).max(100).optional(),
  note: z.string().trim().max(LIVE_LIMITS.textChars).optional(),
  metrics: metricsSchema,
})

const batchItemSchema = reportItemSchema.omit({ note: true })

const nullableMs = z.number().nullable()

const runReportShape = z.object({
  runId: z.string(),
  title: z.string(),
  status: z.string(),
  startedAt: z.string(),
  finishedAt: z.string().nullable(),
  durationMs: nullableMs,
  agents: z.array(
    z.object({
      key: z.string(),
      name: z.string(),
      step: z.number().nullable(),
      status: z.string(),
      startedAt: z.string().nullable(),
      finishedAt: z.string().nullable(),
      durationMs: nullableMs,
      waitMs: nullableMs,
      metrics: z
        .object({
          durationMs: nullableMs,
          tokensIn: nullableMs,
          tokensOut: nullableMs,
          toolCalls: nullableMs,
        })
        .nullable(),
    }),
  ),
  stages: z.array(
    z.object({
      step: z.number().nullable(),
      startedAt: z.string().nullable(),
      finishedAt: z.string().nullable(),
      durationMs: nullableMs,
      agents: z.array(z.string()),
    }),
  ),
  criticalPath: z.object({ agents: z.array(z.string()), durationMs: z.number() }),
  totals: z.object({ tokensIn: nullableMs, tokensOut: nullableMs, toolCalls: nullableMs }),
})

function seconds(ms: number | null): string {
  return ms === null ? '?' : `${Math.round(ms / 100) / 10}s`
}

async function teamFor(
  context: McpContext,
  workflowId: string | undefined,
): Promise<LiveTeam | null> {
  if (workflowId === undefined) return null
  const snapshot = await context.workflows.read(context.principal.userId, workflowId)
  return liveTeamOf(snapshot.workspace)
}

export function registerLiveTools(server: McpServer, context: McpContext): void {
  const { live, principal } = context

  server.registerTool(
    'live_start',
    {
      title: 'Start a live run',
      description:
        'Open a live run on the Agentis "Ao vivo" page so the user watches the team work in real time. Call it once before the work starts. Pass workflowId when running an Agentis team (the skill tells you which), so the page shows that team; without it, agents appear as you report them. Returns the runId for live_report and live_finish. To show two copies of the same agent running at the same time (e.g. two judges of one PR), report the second as <slug>#<n> (n from 2 to 99; <slug>#1 is the agent itself): the first report creates the instance next to the agent, with its color, role and stage, and it counts toward the agent limit of the run. Example: {"agent":"juiz-de-achados#2","status":"working","task":"Julga os achados de segurança","progress":10}. Write in Portuguese and keep secrets out.',
      inputSchema: z.object({
        title: z.string().trim().min(1).max(LIVE_LIMITS.titleChars).describe('Short title.'),
        goal: z
          .string()
          .trim()
          .max(LIVE_LIMITS.goalChars)
          .optional()
          .describe("The user's request in one sentence."),
        workflowId: z
          .uuid()
          .optional()
          .describe('Id of the Agentis workflow (team) being run, if any.'),
      }),
      outputSchema: runShape,
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
    },
    (args) =>
      runTool(
        context,
        'live_start',
        {
          access: 'read',
          ...(args.workflowId === undefined ? {} : { workflowId: args.workflowId }),
        },
        async () => {
          const team = await teamFor(context, args.workflowId)
          const run = live.start(principal.userId, {
            title: args.title,
            goal: args.goal ?? '',
            workflowId: args.workflowId ?? null,
            clientName: context.clientName,
            demo: false,
            team,
          })
          const agents = run.agents.map((agent) => agent.key)
          return success(
            `Live run ${run.id} started.${agents.length === 0 ? '' : ` Agents: ${agents.join(', ')}.`} Report each step with live_report and close with live_finish.`,
            runView(run),
          )
        },
      ),
  )

  server.registerTool(
    'live_report',
    {
      title: 'Report live progress',
      description:
        'Tell the "Ao vivo" page what agents are doing now. For one agent send agent (slug or name) with status, task (one sentence about the current work) and progress (0-100) when known. When several agents start or finish together (a round of parallel agents), use live_report_batch (or agents: [...] here) in one call. When an agent finishes, send metrics (durationMs, tokensIn, tokensOut, toolCalls) if you know them. You report the start and the end of every sub-agent you dispatch; a sub-agent whose prompt came from get_agent_bundle with runId reports its own progress in between. Report progress after EVERY file or item touched: count the total (files, items, steps) at the start, then after each one send a report with progress = done / total * 100 and a task saying where it is ("Revisando 21 de 52: src/app.ts", progress 40). When you dispatch a sub-agent, tell it in the prompt to do the same. Never take an agent from near 0 straight to done: the user watches the bar move. Call it whenever an agent starts, changes step, waits, finishes or fails: only agent reports move the team on the page. A note alone is a comment from you and changes no agent, so never use it instead of reporting the agents. If you split one agent\'s work into parts, report the parts under that agent\'s own slug, with progress per part and done only after the last part. To show two copies of the same agent running at the same time (e.g. two judges of one PR), report the second as <slug>#<n> (n from 2 to 99; <slug>#1 is the agent itself): the first report creates the instance next to the agent, with its color, role and stage, and it counts toward the agent limit of the run. Example: {"agent":"juiz-de-achados#2","status":"working","task":"Julga os achados de segurança","progress":10}.',
      inputSchema: z.object({
        runId: runIdSchema,
        agent: z.string().trim().min(1).max(LIVE_LIMITS.agentRefChars).optional(),
        status: agentStatusSchema.optional(),
        task: z.string().trim().max(LIVE_LIMITS.textChars).optional(),
        progress: z.number().min(0).max(100).optional(),
        metrics: metricsSchema,
        agents: z
          .array(reportItemSchema)
          .min(1)
          .max(LIVE_LIMITS.agentsPerRun)
          .optional()
          .describe('Several agents at once, applied in order. Use instead of agent.'),
        note: z.string().trim().max(LIVE_LIMITS.textChars).optional(),
      }),
      outputSchema: runShape,
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
    },
    (args) =>
      runTool(context, 'live_report', { access: 'read' }, () => {
        if (args.agents !== undefined && args.agent !== undefined) {
          return Promise.resolve(
            failure(
              'Send agent for one agent or agents for several, not both. Nothing was recorded.',
            ),
          )
        }
        const reports: LiveReport[] =
          args.agents === undefined
            ? [
                {
                  agent: args.agent,
                  status: args.status,
                  task: args.task,
                  progress: args.progress,
                  note: args.note,
                  metrics: args.metrics,
                },
              ]
            : [
                ...args.agents,
                ...(args.note === undefined || args.note.length === 0 ? [] : [{ note: args.note }]),
              ]
        const before = live.get(principal.userId, args.runId)
        const result = live.reportMany(principal.userId, args.runId, reports)
        if (!result.ok) return Promise.resolve(failure(describeError(result.error)))
        const view = runView(result.value)
        const noteOnly = reports.every((report) => report.agent === undefined)
        const reminder = noteOnly
          ? noteReminder(result.value)
          : before === undefined
            ? ''
            : progressHint(before, result.value)
        return Promise.resolve(success(`Reported. Run at ${view.progress}%.${reminder}`, view))
      }),
  )

  server.registerTool(
    'live_report_batch',
    {
      title: 'Report a round of agents',
      description:
        'Report several agents in ONE call: a round of parallel agents starting, or the agents of a stage finishing. Each report is { agent, status?, task?, progress?, metrics? } and they apply in order, all or nothing (an unknown agent rejects the whole batch). Send metrics (durationMs, tokensIn, tokensOut, toolCalls) for the agents that finish, when known. Between start and finish, raise the progress of each agent after every file or item it touches so the page shows the work advancing. Example: {"runId":"...","reports":[{"agent":"reviewer","status":"done","task":"Revisão entregue","metrics":{"durationMs":42000,"tokensIn":12000,"tokensOut":1800,"toolCalls":14}},{"agent":"judge","status":"working","task":"Consolida as revisões"}]}. To show two copies of the same agent running at the same time (e.g. two judges of one PR), report the second as <slug>#<n> (n from 2 to 99; <slug>#1 is the agent itself): the first report creates the instance next to the agent, with its color, role and stage, and it counts toward the agent limit of the run. Example: {"agent":"juiz-de-achados#2","status":"working","task":"Julga os achados de segurança","progress":10}.',
      inputSchema: z.object({
        runId: runIdSchema,
        reports: z.array(batchItemSchema).min(1).max(LIVE_LIMITS.agentsPerRun),
        note: z
          .string()
          .trim()
          .max(LIVE_LIMITS.textChars)
          .optional()
          .describe('Optional comment written to the diary after the reports.'),
      }),
      outputSchema: runShape,
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
    },
    (args) =>
      runTool(context, 'live_report_batch', { access: 'read' }, () => {
        const reports: LiveReport[] = [
          ...args.reports,
          ...(args.note === undefined || args.note.length === 0 ? [] : [{ note: args.note }]),
        ]
        const before = live.get(principal.userId, args.runId)
        const result = live.reportMany(principal.userId, args.runId, reports)
        if (!result.ok) return Promise.resolve(failure(describeError(result.error)))
        const view = runView(result.value)
        const hint = before === undefined ? '' : progressHint(before, result.value)
        return Promise.resolve(
          success(`Reported ${args.reports.length} agents. Run at ${view.progress}%.${hint}`, view),
        )
      }),
  )

  server.registerTool(
    'get_run_report',
    {
      title: 'Get live run report',
      description:
        'Numbers of a live run, usually after live_finish: duration of the run, of each agent (with the wait for the previous stage) and of each stage, the critical path (the longest agent of each stage) and the token and tool call totals from the metrics you reported. Example: {"runId":"..."}.',
      inputSchema: z.object({ runId: runIdSchema }),
      outputSchema: runReportShape,
      annotations: { readOnlyHint: true, idempotentHint: true },
    },
    (args) =>
      runTool(context, 'get_run_report', { access: 'read' }, () => {
        const run = live.get(principal.userId, args.runId)
        if (run === undefined) {
          return Promise.resolve(
            failure(
              'Live run not found. It may belong to another account or be gone (finished runs are kept for a while). Start one with live_start.',
            ),
          )
        }
        const report = liveRunReport(run)
        const path = report.criticalPath.agents.join(' -> ')
        return Promise.resolve(
          success(
            `Run ${report.status} in ${seconds(report.durationMs)}; ${report.stages.length} stages; critical path ${path === '' ? 'empty' : path} (${seconds(report.criticalPath.durationMs)}).`,
            report,
          ),
        )
      }),
  )

  server.registerTool(
    'live_finish',
    {
      title: 'Finish a live run',
      description:
        'Close the live run with done, failed or cancelled and a one or two sentence summary of the result. Agents still working are settled to match.',
      inputSchema: z.object({
        runId: runIdSchema,
        status: z.enum(LIVE_FINISH_STATUSES),
        summary: z.string().trim().max(LIVE_LIMITS.goalChars).default(''),
      }),
      outputSchema: runShape,
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    },
    (args) =>
      runTool(context, 'live_finish', { access: 'read' }, () => {
        const result = live.finish(principal.userId, args.runId, {
          status: args.status,
          summary: args.summary,
        })
        if (!result.ok) return Promise.resolve(failure(describeError(result.error)))
        return Promise.resolve(success(`Run ${args.status}.`, runView(result.value)))
      }),
  )
}
