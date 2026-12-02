import { diffWorkspaces, ok, summarizeDiff, type Workspace } from '@agentis/core'
import type { McpServer } from '@modelcontextprotocol/server'
import { z } from 'zod'
import type { McpContext } from '../context'
import { runTool, success } from '../toolKit'
import { mutateWorkspace } from './mutate'
import { expectedRevisionSchema, workflowIdSchema } from './shapes'

const MAX_LISTED_REVISIONS = 30
const revisionNumber = z.number().int().min(1)

const revisionEntryShape = z.object({
  revision: z.number(),
  createdAt: z.string(),
  source: z.string(),
  clientName: z.string().nullable(),
  summary: z.string(),
})

const diffShape = z.object({
  workflow: z.array(z.object({ field: z.string(), from: z.unknown(), to: z.unknown() })),
  agents: z.object({
    added: z.array(z.string()),
    removed: z.array(z.string()),
    changed: z.array(z.object({ slug: z.string(), fields: z.array(z.string()) })),
  }),
  skills: z.object({
    added: z.array(z.string()),
    removed: z.array(z.string()),
    changed: z.array(
      z.object({
        slug: z.string(),
        fields: z.array(z.string()),
        files: z.object({
          added: z.array(z.string()),
          removed: z.array(z.string()),
          changed: z.array(z.string()),
        }),
      }),
    ),
  }),
  links: z.object({ added: z.array(z.string()), removed: z.array(z.string()) }),
  delegations: z.object({
    added: z.array(z.string()),
    removed: z.array(z.string()),
    stepChanged: z.array(
      z.object({ delegation: z.string(), from: z.number().nullable(), to: z.number().nullable() }),
    ),
  }),
})

async function workspaceAt(
  context: McpContext,
  workflowId: string,
  revision: number | undefined,
): Promise<{ workspace: Workspace; revision: number }> {
  if (revision === undefined) {
    const snapshot = await context.workflows.read(context.principal.userId, workflowId)
    return { workspace: snapshot.workspace, revision: snapshot.revision }
  }
  const stored = await context.workflows.readRevision(
    context.principal.userId,
    workflowId,
    revision,
  )
  return { workspace: stored.workspace, revision }
}

export function registerRevisionReadTools(server: McpServer, context: McpContext): void {
  const { workflows, principal } = context

  server.registerTool(
    'list_revisions',
    {
      title: 'List revisions',
      description: `History of a workflow, newest first: each saved revision with its date, source (web, mcp, import, community), client and a one-line summary of the change. The last ${workflows.revisionsKept} revisions are kept. Use diff_revisions to see what changed and restore_revision to go back. Example: {"workflowId":"...","limit":10}.`,
      inputSchema: z.object({
        workflowId: workflowIdSchema,
        limit: z.number().int().min(1).max(MAX_LISTED_REVISIONS).optional(),
      }),
      outputSchema: z.object({ revision: z.number(), items: z.array(revisionEntryShape) }),
      annotations: { readOnlyHint: true, idempotentHint: true },
    },
    (args) =>
      runTool(
        context,
        'list_revisions',
        { access: 'read', workflowId: args.workflowId },
        async () => {
          const result = await workflows.revisions(
            principal.userId,
            args.workflowId,
            args.limit ?? MAX_LISTED_REVISIONS,
          )
          const oldest = result.items.at(-1)?.revision
          return success(
            `Revision ${result.revision} now; ${result.items.length} revisions listed${oldest === undefined ? '' : ` back to ${oldest}`}.`,
            result,
          )
        },
      ),
  )

  server.registerTool(
    'diff_revisions',
    {
      title: 'Diff revisions',
      description:
        'What changed between two revisions of a workflow: workflow fields, agents and skills added, removed or changed (with the fields and supporting files), skill links and delegations (including step changes). Items are matched by id, so a renamed slug shows as changed. Leave "to" out to compare with the current revision. Example: {"workflowId":"...","from":12,"to":15}.',
      inputSchema: z.object({
        workflowId: workflowIdSchema,
        from: revisionNumber.describe('Older revision (see list_revisions).'),
        to: revisionNumber.optional().describe('Newer revision; the current one when omitted.'),
      }),
      outputSchema: z.object({
        from: z.number(),
        to: z.number(),
        summary: z.string(),
        diff: diffShape,
      }),
      annotations: { readOnlyHint: true, idempotentHint: true },
    },
    (args) =>
      runTool(
        context,
        'diff_revisions',
        { access: 'read', workflowId: args.workflowId },
        async () => {
          const from = await workspaceAt(context, args.workflowId, args.from)
          const to = await workspaceAt(context, args.workflowId, args.to)
          const diff = diffWorkspaces(from.workspace, to.workspace)
          const summary = summarizeDiff(diff)
          return success(`From revision ${from.revision} to ${to.revision}: ${summary}`, {
            from: from.revision,
            to: to.revision,
            summary,
            diff,
          })
        },
      ),
  )
}

export function registerRevisionWriteTools(server: McpServer, context: McpContext): void {
  server.registerTool(
    'restore_revision',
    {
      title: 'Restore revision',
      description:
        'Bring a workflow back to an older revision. Nothing is lost: it saves a NEW revision with the old content (same workflow id), so it can be undone the same way. Ask the user first and check the change with diff_revisions. Example: {"workflowId":"...","revision":12,"expectedRevision":15}.',
      inputSchema: z.object({
        workflowId: workflowIdSchema,
        revision: revisionNumber.describe('Revision to bring back (see list_revisions).'),
        expectedRevision: expectedRevisionSchema,
      }),
      outputSchema: z.object({
        revision: z.number(),
        restoredFrom: z.number(),
        summary: z.string(),
      }),
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
    },
    (args) =>
      runTool(
        context,
        'restore_revision',
        { access: 'write', workflowId: args.workflowId },
        async () => {
          const old = await context.workflows.readRevision(
            context.principal.userId,
            args.workflowId,
            args.revision,
          )
          const current = await context.workflows.read(context.principal.userId, args.workflowId)
          const summary = summarizeDiff(diffWorkspaces(current.workspace, old.workspace))
          const result = await mutateWorkspace(
            context,
            args.workflowId,
            args.expectedRevision,
            () => ok(old.workspace),
            `restore of revision ${args.revision}`,
          )
          return success(
            `Restored revision ${args.revision} as revision ${result.summary.revision}: ${summary}`,
            { revision: result.summary.revision, restoredFrom: args.revision, summary },
          )
        },
      ),
  )
}
