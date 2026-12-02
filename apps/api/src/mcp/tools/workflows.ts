import { createWorkspace, updateWorkspace, type Workspace } from '@agentis/core'
import type { McpServer } from '@modelcontextprotocol/server'
import { z } from 'zod'
import { API_LIMITS, PROJECT_FILTER_NONE } from '../../contract'
import type { McpContext } from '../context'
import { skillExposures, type SkillExposure } from '../skills/catalog'
import { ToolInputError, runTool, success } from '../toolKit'
import {
  expectedRevisionSchema,
  loadProjectIndex,
  problemsShape,
  projectIdSchema,
  projectRefOf,
  summarizeProblems,
  toWorkflowView,
  workflowIdSchema,
  workflowListItemShape,
  workflowSummaryShape,
} from './shapes'

function countsOf(ws: Workspace) {
  return {
    agents: ws.agents.length,
    skills: ws.skills.length,
    links: ws.links.length,
    delegations: ws.delegations.length,
  }
}

function exposureOf(exposure: SkillExposure | undefined): SkillExposure {
  return exposure ?? { skillName: null, skillPublished: false, skillNote: null }
}

function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? '' : 's'}`
}

export function registerWorkflowReadTools(server: McpServer, context: McpContext): void {
  const { workflows, principal } = context

  server.registerTool(
    'list_workflows',
    {
      title: 'List workflows',
      description:
        'List the workflows (agent teams) of the connected account, newest first, each with its project (or null). Use it to find a workflowId. Filter by project with projectId (see list_projects) or "none". Each item also says whether this connection offers it as the skill /agentis:<skillName> (skillPublished) and, when not or when large files were left out, why (skillNote). Example: {"query":"review","limit":10}.',
      inputSchema: z.object({
        query: z
          .string()
          .trim()
          .max(100)
          .optional()
          .describe('Case-insensitive text to find in the name or description.'),
        sort: z.enum(['updated', 'created', 'name']).default('updated'),
        order: z.enum(['asc', 'desc']).default('desc'),
        limit: z.number().int().min(1).max(50).default(20),
        offset: z.number().int().min(0).default(0),
        projectId: z
          .union([z.literal(PROJECT_FILTER_NONE), z.uuid()])
          .optional()
          .describe(
            'Only workflows of this project (id from list_projects), or "none" for workflows without a project.',
          ),
      }),
      outputSchema: z.object({ items: z.array(workflowListItemShape), total: z.number() }),
      annotations: { readOnlyHint: true, idempotentHint: true },
    },
    (args) =>
      runTool(context, 'list_workflows', { access: 'read' }, async () => {
        const list = await workflows.list(principal.userId, {
          q: args.query,
          sort: args.sort,
          order: args.order,
          limit: args.limit,
          offset: args.offset,
          project: args.projectId,
        })
        const index = await loadProjectIndex(context)
        const workspaces = await workflows.readMany(
          principal.userId,
          list.items.map((item) => item.id),
        )
        const exposures = await skillExposures(context, workspaces)
        const items = list.items.map((item) => ({
          ...toWorkflowView(item, index),
          ...exposureOf(exposures.get(item.id)),
        }))
        return success(
          `${plural(list.total, 'workflow')} found, showing ${items.length} from offset ${args.offset}.`,
          { items, total: list.total },
        )
      }),
  )

  server.registerTool(
    'get_workflow',
    {
      title: 'Get workflow',
      description:
        'Read the metadata, counts and a summary of problems of one workflow, and whether this connection offers it as the skill /agentis:<skillName> (skillPublished, skillNote). Use get_workflow_graph to see its agents and skills.',
      inputSchema: z.object({ workflowId: workflowIdSchema }),
      outputSchema: workflowListItemShape.extend({ problems: problemsShape }),
      annotations: { readOnlyHint: true, idempotentHint: true },
    },
    (args) =>
      runTool(
        context,
        'get_workflow',
        { access: 'read', workflowId: args.workflowId },
        async () => {
          const snapshot = await workflows.read(principal.userId, args.workflowId)
          const { workspace } = snapshot
          const problems = summarizeProblems(workspace, 10)
          const index = await loadProjectIndex(context)
          const exposures = await skillExposures(context, new Map([[workspace.id, workspace]]))
          return success(
            `"${workspace.name}" at revision ${snapshot.revision}: ${plural(workspace.agents.length, 'agent')}, ${plural(workspace.skills.length, 'skill')}, ${problems.errors} errors, ${problems.warnings} warnings.`,
            {
              id: workspace.id,
              name: workspace.name,
              description: workspace.description,
              counts: countsOf(workspace),
              revision: snapshot.revision,
              updatedAt: snapshot.updatedAt,
              lastEditSource: snapshot.lastEditSource,
              project: projectRefOf(snapshot.projectId, index),
              community: snapshot.community,
              ...exposureOf(exposures.get(workspace.id)),
              problems,
            },
          )
        },
      ),
  )
}

export function registerWorkflowWriteTools(server: McpServer, context: McpContext): void {
  const { workflows, principal } = context

  server.registerTool(
    'create_workflow',
    {
      title: 'Create workflow',
      description:
        'Create an empty workflow, optionally inside a project (projectId from list_projects). If the user mentions a client or theme, list the projects first. Then fill it with apply_ops. Example: {"name":"Code review team","description":"Reviews pull requests"}.',
      inputSchema: z.object({
        name: z.string().trim().min(1).max(80),
        description: z.string().max(500).optional(),
        projectId: projectIdSchema.optional().describe('Project to put the workflow in.'),
      }),
      outputSchema: z.object({ workflow: workflowSummaryShape }),
      annotations: { readOnlyHint: false, destructiveHint: false },
    },
    (args) =>
      runTool(context, 'create_workflow', { access: 'write' }, async () => {
        const created = createWorkspace(args.name)
        if (!created.ok) throw new ToolInputError(created.error.message)
        const described =
          args.description === undefined
            ? created
            : updateWorkspace(created.value, { description: args.description })
        if (!described.ok) throw new ToolInputError(described.error.message)
        const summary = await workflows.createFromWorkspace(
          principal.userId,
          described.value,
          'mcp',
          { projectId: args.projectId, summary: 'create_workflow' },
        )
        const index = await loadProjectIndex(context)
        return success(
          `Created "${summary.name}" (id ${summary.id}), revision ${summary.revision}.`,
          {
            workflow: toWorkflowView(summary, index),
          },
        )
      }),
  )

  server.registerTool(
    'rename_workflow',
    {
      title: 'Rename workflow',
      description:
        'Change the name and/or description of a workflow. Example: {"workflowId":"...","name":"New name"}.',
      inputSchema: z.object({
        workflowId: workflowIdSchema,
        name: z.string().trim().min(1).max(80).optional(),
        description: z.string().max(500).optional(),
        expectedRevision: expectedRevisionSchema,
      }),
      outputSchema: z.object({ workflow: workflowSummaryShape }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    },
    (args) =>
      runTool(
        context,
        'rename_workflow',
        { access: 'write', workflowId: args.workflowId },
        async () => {
          if (args.name === undefined && args.description === undefined) {
            throw new ToolInputError('Pass "name" and/or "description".')
          }
          const summary = await workflows.patch(
            principal.userId,
            args.workflowId,
            { name: args.name, description: args.description, revision: args.expectedRevision },
            { source: 'mcp', clientName: context.clientName, summary: 'rename_workflow' },
          )
          const index = await loadProjectIndex(context)
          return success(`Updated "${summary.name}", now at revision ${summary.revision}.`, {
            workflow: toWorkflowView(summary, index),
          })
        },
      ),
  )

  server.registerTool(
    'duplicate_workflow',
    {
      title: 'Duplicate workflow',
      description:
        'Copy a workflow with new ids for everything. The copy is named "<name> (cópia)" unless you pass "name".',
      inputSchema: z.object({
        workflowId: workflowIdSchema,
        name: z.string().trim().min(1).max(80).optional(),
        projectId: projectIdSchema
          .optional()
          .describe('Project for the copy. Without it the copy stays in the original project.'),
      }),
      outputSchema: z.object({ workflow: workflowSummaryShape }),
      annotations: { readOnlyHint: false, destructiveHint: false },
    },
    (args) =>
      runTool(
        context,
        'duplicate_workflow',
        { access: 'write', workflowId: args.workflowId },
        async () => {
          const summary = await workflows.duplicate(
            principal.userId,
            args.workflowId,
            args.name,
            'mcp',
            { projectId: args.projectId },
          )
          const index = await loadProjectIndex(context)
          return success(`Created the copy "${summary.name}" (id ${summary.id}).`, {
            workflow: toWorkflowView(summary, index),
          })
        },
      ),
  )

  server.registerTool(
    'delete_workflow',
    {
      title: 'Delete workflow',
      description:
        'Delete a workflow with all its agents and skills. Destructive: ask the user first. "confirmName" must equal the workflow name exactly (read it with get_workflow). It can be restored from the Agentis app for 1 hour, not through MCP.',
      inputSchema: z.object({
        workflowId: workflowIdSchema,
        confirmName: z.string().describe('The exact current name of the workflow.'),
      }),
      outputSchema: z.object({ deleted: z.boolean(), restorableUntil: z.string() }),
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true },
    },
    (args) =>
      runTool(
        context,
        'delete_workflow',
        { access: 'write', workflowId: args.workflowId },
        async () => {
          const { workspace } = await workflows.read(principal.userId, args.workflowId)
          if (workspace.name !== args.confirmName) {
            throw new ToolInputError(
              'confirmName does not match the workflow name. Read the name with get_workflow and confirm the deletion with the user. Nothing was deleted.',
            )
          }
          await workflows.remove(principal.userId, args.workflowId)
          const restorableUntil = new Date(
            Date.now() + API_LIMITS.restoreWindowMinutes * 60_000,
          ).toISOString()
          return success(
            `Deleted "${workspace.name}". It can be restored from the app until ${restorableUntil}.`,
            { deleted: true, restorableUntil },
          )
        },
      ),
  )
}
