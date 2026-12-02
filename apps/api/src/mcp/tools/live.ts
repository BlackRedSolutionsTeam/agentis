import { LIVE_LIMITS, liveRunProgress, liveTeamOf, type LiveTeam } from '@agentis/core'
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
    return `${error.message} Use one of these agent slugs: ${error.candidates.join(', ')}.`
  }
  if (error.code === 'run_finished') {
    return 'This run already finished. Start a new one with live_start if there is more work.'
  }
  return error.message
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
        'Tell the "Ao vivo" page what an agent is doing now. Send agent (slug or name) with status, task (one sentence about the current work) and progress (0-100) when known. Send note alone for a message from you that is not tied to an agent. Call it when an agent starts, changes step, waits, finishes or fails.',
      inputSchema: z.object({
        runId: runIdSchema,
        agent: z.string().trim().min(1).max(LIVE_LIMITS.agentRefChars).optional(),
        status: agentStatusSchema.optional(),
        task: z.string().trim().max(LIVE_LIMITS.textChars).optional(),
        progress: z.number().min(0).max(100).optional(),
        note: z.string().trim().max(LIVE_LIMITS.textChars).optional(),
      }),
      outputSchema: runShape,
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
    },
    (args) =>
      runTool(context, 'live_report', { access: 'read' }, () => {
        const result = live.report(principal.userId, args.runId, {
          agent: args.agent,
          status: args.status,
          task: args.task,
          progress: args.progress,
          note: args.note,
        })
        if (!result.ok) return Promise.resolve(failure(describeError(result.error)))
        const view = runView(result.value)
        return Promise.resolve(success(`Reported. Run at ${view.progress}%.`, view))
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
