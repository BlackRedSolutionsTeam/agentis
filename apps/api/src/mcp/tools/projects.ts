import { AGENT_COLORS } from '@agentis/core'
import type { McpServer } from '@modelcontextprotocol/server'
import { z } from 'zod'
import type { ProjectSummary } from '../../contract'
import type { McpContext } from '../context'
import { runTool, success } from '../toolKit'
import { projectIdSchema, workflowIdSchema } from './shapes'

const MAX_MOVE_WORKFLOWS = 100

const colorSchema = z.enum(AGENT_COLORS)
const nameSchema = z.string().trim().min(1).max(80)

const projectShape = z.object({
  id: z.string(),
  name: z.string(),
  color: z.string(),
  workflowCount: z.number(),
})

function toProjectView(project: ProjectSummary) {
  return {
    id: project.id,
    name: project.name,
    color: project.color,
    workflowCount: project.workflowCount,
  }
}

function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? '' : 's'}`
}

export function registerProjectReadTools(server: McpServer, context: McpContext): void {
  const { projects, principal } = context

  server.registerTool(
    'list_projects',
    {
      title: 'List projects',
      description:
        'List the projects (folders that group workflows) of the connected account in the order shown in the app, with how many workflows each holds and how many workflows have no project. Use it to find a projectId before create_workflow, duplicate_workflow, import_agent_file, move_workflow or list_workflows.',
      inputSchema: z.object({}),
      outputSchema: z.object({
        items: z.array(projectShape),
        unassignedCount: z.number(),
      }),
      annotations: { readOnlyHint: true, idempotentHint: true },
    },
    () =>
      runTool(context, 'list_projects', { access: 'read' }, async () => {
        const list = await projects.list(principal.userId)
        return success(
          `${plural(list.items.length, 'project')}; ${plural(list.unassignedCount, 'workflow')} without a project.`,
          { items: list.items.map(toProjectView), unassignedCount: list.unassignedCount },
        )
      }),
  )
}

export function registerProjectWriteTools(server: McpServer, context: McpContext): void {
  const { projects, workflows, principal } = context

  server.registerTool(
    'create_project',
    {
      title: 'Create project',
      description:
        'Create a project (a folder that groups workflows). It goes last in the list. The name must be unique in the account, ignoring case and accents. "color" is optional and defaults to the next free color. Example: {"name":"Cliente Acme"}.',
      inputSchema: z.object({ name: nameSchema, color: colorSchema.optional() }),
      outputSchema: z.object({ project: projectShape }),
      annotations: { readOnlyHint: false, destructiveHint: false },
    },
    (args) =>
      runTool(context, 'create_project', { access: 'write' }, async () => {
        const project = await projects.create(principal.userId, {
          name: args.name,
          color: args.color,
        })
        return success(`Created the project "${project.name}" (id ${project.id}).`, {
          project: toProjectView(project),
        })
      }),
  )

  server.registerTool(
    'update_project',
    {
      title: 'Update project',
      description:
        'Rename a project, change its color and/or reorder it. "after" is the id of the project it should come right after, or null to put it first. Deleting projects is not available through MCP. Example: {"projectId":"...","name":"Cliente Acme 2025"}.',
      inputSchema: z.object({
        projectId: projectIdSchema,
        name: nameSchema.optional(),
        color: colorSchema.optional(),
        after: z.uuid().nullable().optional(),
      }),
      outputSchema: z.object({ project: projectShape }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    },
    (args) =>
      runTool(context, 'update_project', { access: 'write' }, async () => {
        const project = await projects.update(principal.userId, args.projectId, {
          name: args.name,
          color: args.color,
          after: args.after,
        })
        return success(`Updated the project "${project.name}".`, {
          project: toProjectView(project),
        })
      }),
  )

  server.registerTool(
    'move_workflow',
    {
      title: 'Move workflows to a project',
      description:
        'Move up to 100 workflows into a project, or out of any project with projectId null. Does not edit the workflows: revision and content stay the same. All or nothing: if one workflow or the project is not found, nothing moves. Example: {"workflowIds":["..."],"projectId":"..."}.',
      inputSchema: z.object({
        workflowIds: z.array(workflowIdSchema).min(1).max(MAX_MOVE_WORKFLOWS),
        projectId: projectIdSchema.nullable(),
      }),
      outputSchema: z.object({ moved: z.number() }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    },
    (args) =>
      runTool(context, 'move_workflow', { access: 'write' }, async () => {
        const result = await workflows.move(principal.userId, args.workflowIds, args.projectId)
        const target = args.projectId === null ? 'no project' : `project ${args.projectId}`
        return success(`Moved ${plural(result.moved, 'workflow')} to ${target}.`, {
          moved: result.moved,
        })
      }),
  )
}
