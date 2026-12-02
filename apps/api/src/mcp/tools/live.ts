import {
  LIVE_LIMITS,
  liveRunProgress,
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
    return `${error.message}${hint} Use one of these agent slugs: ${error.candidates.join(', ')}. Nothing was recorded.`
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

const reportItemSchema = z.object({
  agent: z.string().trim().min(1).max(LIVE_LIMITS.agentRefChars).describe('Agent slug or name.'),
  status: agentStatusSchema.optional(),
  task: z.string().trim().max(LIVE_LIMITS.textChars).optional(),
  progress: z.number().min(0).max(100).optional(),
  note: z.string().trim().max(LIVE_LIMITS.textChars).optional(),
})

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
        'Open a live run on the Agentis "Ao vivo" page so the user watches the team work in real time. Call it once before the work starts. Pass workflowId when running an Agentis team (the skill tells you which), so the page shows that team; without it, agents appear as you report them. Returns the runId for live_report and live_finish. Write in Portuguese and keep secrets out.',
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
        'Tell the "Ao vivo" page what agents are doing now. For one agent send agent (slug or name) with status, task (one sentence about the current work) and progress (0-100) when known. When several agents start or finish together (a round of parallel agents), send them all in agents: [{ agent, status, task, progress }] in one call. Call it whenever an agent starts, changes step, waits, finishes or fails: only agent reports move the team on the page. A note alone is a comment from you and changes no agent, so never use it instead of reporting the agents. If you split one agent\'s work into parts, report the parts under that agent\'s own slug, with progress per part and done only after the last part.',
      inputSchema: z.object({
        runId: runIdSchema,
        agent: z.string().trim().min(1).max(LIVE_LIMITS.agentRefChars).optional(),
        status: agentStatusSchema.optional(),
        task: z.string().trim().max(LIVE_LIMITS.textChars).optional(),
        progress: z.number().min(0).max(100).optional(),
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
                },
              ]
            : [
                ...args.agents,
                ...(args.note === undefined || args.note.length === 0 ? [] : [{ note: args.note }]),
              ]
        const result = live.reportMany(principal.userId, args.runId, reports)
        if (!result.ok) return Promise.resolve(failure(describeError(result.error)))
        const view = runView(result.value)
        const noteOnly = reports.every((report) => report.agent === undefined)
        const reminder = noteOnly ? noteReminder(result.value) : ''
        return Promise.resolve(success(`Reported. Run at ${view.progress}%.${reminder}`, view))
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
