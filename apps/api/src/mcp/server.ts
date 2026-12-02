import { McpServer } from '@modelcontextprotocol/server'
import { APP_INFO } from '@agentis/core'
import type { McpContext } from './context'
import { registerBuildTeamPrompt } from './prompts/buildTeam'
import { registerGuide } from './resources/guide'
import { registerTeamSkills } from './skills/teamSkills'
import { registerEditTools } from './tools/edit'
import { registerGraphTools } from './tools/graph'
import { registerLiveTools } from './tools/live'
import { registerProjectReadTools, registerProjectWriteTools } from './tools/projects'
import { registerUploadTools } from './tools/upload'
import { registerWorkflowReadTools, registerWorkflowWriteTools } from './tools/workflows'

const MAX_TOOL_INPUT_ELEMENTS = 100_000

const READ_ONLY_NOTE =
  ' This connection is read-only: the editing tools are not available. If the user wants changes, ask them to create a read-write token in Agentis under Conta > Conectar IA.'

function instructionsFor(context: McpContext): string {
  const base =
    'Agentis edits teams of AI agents: workflows with agents, skills, skill links and agent-to-agent delegation (orchestrator -> sub-agents). ' +
    'Read the resource agentis://guide first, then list_workflows, get_workflow_graph and build or change a team with apply_ops (atomic batch). ' +
    'Pass expectedRevision on writes, validate with list_problems, and never delete anything the user did not ask you to delete. ' +
    'Each workflow with at least one agent is also offered as a skill, invoked as /agentis:<name>. ' +
    'While running a team, narrate it on the live page with live_start, live_report and live_finish.'
  return context.principal.scope === 'write' ? base : `${base}${READ_ONLY_NOTE}`
}

export function createAgentisMcpServer(context: McpContext): McpServer {
  const server = new McpServer(
    { name: 'agentis', version: APP_INFO.version },
    { instructions: instructionsFor(context), maxToolInputElements: MAX_TOOL_INPUT_ELEMENTS },
  )
  registerWorkflowReadTools(server, context)
  registerProjectReadTools(server, context)
  registerGraphTools(server, context)
  registerLiveTools(server, context)
  if (context.principal.scope === 'write') {
    registerWorkflowWriteTools(server, context)
    registerProjectWriteTools(server, context)
    registerEditTools(server, context)
    registerUploadTools(server, context)
  }
  registerGuide(server)
  registerBuildTeamPrompt(server)
  registerTeamSkills(server, context)
  return server
}
