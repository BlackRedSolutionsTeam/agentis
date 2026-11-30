import { EXPORT_TARGET_IDS } from '@agentis/core'
import type { McpServer } from '@modelcontextprotocol/server'
import { z } from 'zod'
import { GUIDE_URI } from '../resources/guide'

const argsSchema = z.object({
  goal: z.string().min(1).max(2000).describe('What the team must accomplish, in plain words.'),
  workflowId: z
    .string()
    .max(64)
    .optional()
    .describe('Existing workflow to extend. Leave empty to create a new one.'),
  targets: z
    .string()
    .max(200)
    .optional()
    .describe(`Comma separated export targets to check: ${EXPORT_TARGET_IDS.join(', ')}.`),
})

function buildText(args: z.infer<typeof argsSchema>): string {
  const target =
    args.workflowId === undefined || args.workflowId === ''
      ? 'Create a new workflow with create_workflow.'
      : `Work in the existing workflow ${args.workflowId}: read it first with get_workflow_graph and keep what is already there unless it conflicts with the goal.`
  const targets =
    args.targets === undefined || args.targets === ''
      ? 'Preview the export for claude-code with preview_export.'
      : `Preview the export for ${args.targets} with preview_export and report the warnings.`
  return `Build a team of agents in Agentis for this goal:

${args.goal}

Steps:
1. Read the resource ${GUIDE_URI} if you have not yet.
2. ${target}
3. Design the team: one orchestrator that splits the work, sub-agents with a single clear job each (a sub-agent may call another sub-agent when a step needs its own specialist), and skills holding reusable procedures or reference material. Prefer few, focused agents.
4. Create everything with ONE apply_ops call: agents (name, description saying when to use it, full instructions), skills (description saying when to load it, instructions, supporting files when useful), links (agent -> skill) and delegations (orchestrator -> sub-agents). Leave out positions so autoLayout arranges the layers.
5. Run list_problems and fix every error; consider the warnings about delegation depth.
6. ${targets}
7. Summarize for the user: the team structure (who delegates to whom), which skills each agent has and any warning they should know. Do not delete existing content without asking.`
}

export function registerBuildTeamPrompt(server: McpServer): void {
  server.registerPrompt(
    'build_agent_team',
    {
      title: 'Build an agent team',
      description:
        'Guides you to design and create an orchestrator with sub-agents and skills in Agentis for a goal, using apply_ops, then validate and preview the export.',
      argsSchema,
    },
    (args) => ({
      messages: [
        { role: 'user' as const, content: { type: 'text' as const, text: buildText(args) } },
      ],
    }),
  )
}
