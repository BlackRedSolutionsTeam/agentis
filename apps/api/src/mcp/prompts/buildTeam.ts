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
})

function buildText(args: z.infer<typeof argsSchema>): string {
  const target =
    args.workflowId === undefined || args.workflowId === ''
      ? 'Create a new workflow with create_workflow.'
      : `Work in the existing workflow ${args.workflowId}: read it first with get_workflow_graph and keep what is already there unless it conflicts with the goal.`
  return `Build a team of agents in Agentis for this goal:

${args.goal}

Steps:
1. Read the resource ${GUIDE_URI} if you have not yet.
2. ${target}
3. Design the team: one orchestrator that splits the work, sub-agents with a single clear job each (a sub-agent may call another sub-agent when a step needs its own specialist), and skills holding reusable procedures or reference material. Prefer few, focused agents.
4. Create everything with ONE apply_ops call: agents (name, description saying when to use it, full instructions), skills (description saying when to load it, instructions, supporting files when useful), links (agent -> skill) and delegations (orchestrator -> sub-agents). Leave out positions so autoLayout arranges the layers.
5. Run list_problems and fix every error; consider the warnings about delegation depth.
6. Summarize for the user: the team structure (who delegates to whom), which skills each agent has, any warning they should know, and that the workflow can be invoked in Claude Code as /agentis:<name>. Do not delete existing content without asking.`
}

export function registerBuildTeamPrompt(server: McpServer): void {
  server.registerPrompt(
    'build_agent_team',
    {
      title: 'Build an agent team',
      description:
        'Guides you to design and create an orchestrator with sub-agents and skills in Agentis for a goal, using apply_ops, then validate it with list_problems.',
      argsSchema,
    },
    (args) => ({
      messages: [
        { role: 'user' as const, content: { type: 'text' as const, text: buildText(args) } },
      ],
    }),
  )
}
