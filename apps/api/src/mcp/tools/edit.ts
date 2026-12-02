import {
  MAX_EDITS_PER_OP,
  MAX_OPS_PER_BATCH,
  agentEditSchema,
  agentPatchSchema,
  checkOps,
  delegationStepSchema,
  opSchema,
  organizeAll,
  placeNodes,
  skillEditSchema,
  skillFileSchema,
  skillPatchSchema,
  unplacedNodeIds,
  type CreatedItem,
  type Op,
} from '@agentis/core/commands'
import { ok, type Workspace } from '@agentis/core'
import type { McpServer } from '@modelcontextprotocol/server'
import { z } from 'zod'
import { ProblemError } from '../../http/problem'
import { checkWorkspaceDocument } from '../../workflows/documentCodec'
import { linkedProblem } from '../../workflows/service'
import type { McpContext } from '../context'
import { runTool, success } from '../toolKit'
import { mutateWithOps, mutateWorkspace, type OpsOutcome } from './mutate'
import {
  countsShape,
  delegationIssues,
  expectedRevisionSchema,
  issueShape,
  itemRefShape,
  problemsShape,
  summarizeProblems,
  workflowIdSchema,
} from './shapes'

const WRITE_HINTS = { readOnlyHint: false, destructiveHint: false } as const
const REF = z.string().min(1).max(200)

function firstCreated(outcome: OpsOutcome): CreatedItem {
  const [created] = outcome.applied.created
  if (created === undefined) throw new Error('Operação sem item criado.')
  return created
}

function itemOf(created: CreatedItem) {
  return { id: created.id, slug: created.slug, name: created.name }
}

const revisionOnly = z.object({ revision: z.number(), notes: z.array(z.string()) })

const opErrorShape = z.object({
  index: z.number(),
  op: z.string(),
  code: z.string(),
  message: z.string(),
  candidates: z.array(z.string()).optional(),
})

interface DryRunArgs {
  workflowId: string
  ops: Op[]
  expectedRevision?: number | undefined
  autoLayout: boolean
}

function countsOf(workspace: Workspace) {
  return {
    agents: workspace.agents.length,
    skills: workspace.skills.length,
    links: workspace.links.length,
    delegations: workspace.delegations.length,
  }
}

async function dryRunOps(context: McpContext, args: DryRunArgs) {
  const snapshot = await context.workflows.read(context.principal.userId, args.workflowId)
  if (snapshot.community?.kind === 'copy') throw linkedProblem()
  if (args.expectedRevision !== undefined && args.expectedRevision !== snapshot.revision) {
    throw new ProblemError('revision_conflict', 'Revisão diferente.', {
      current: {
        revision: snapshot.revision,
        updatedAt: snapshot.updatedAt,
        lastEditSource: snapshot.lastEditSource,
      },
    })
  }
  const checked = checkOps(snapshot.workspace, args.ops, { autoLayout: args.autoLayout })
  const errors = checked.errors.map((error) => ({
    index: error.index,
    op: error.op,
    code: error.code,
    message: error.message,
    ...(error.candidates === undefined || error.candidates.length === 0
      ? {}
      : { candidates: error.candidates }),
  }))
  if (errors.length === 0) {
    const document = checkWorkspaceDocument({ ...checked.workspace, id: args.workflowId })
    if (!document.ok) {
      errors.push({
        index: -1,
        op: 'document',
        code: 'invalid_document',
        message: `The batch would produce an invalid workflow: ${document.errors
          .slice(0, 5)
          .map((error) => error.message)
          .join(' | ')}`,
      })
    }
  }
  const problems = summarizeProblems(checked.workspace, 20)
  const listed = errors
    .slice(0, 10)
    .map((error) => `ops[${error.index}] (${error.op}): ${error.message}`)
    .join(' ')
  const verdict =
    errors.length === 0
      ? `Dry run: all ${args.ops.length} ops would apply. Nothing was saved.`
      : `Dry run: ${errors.length} of ${args.ops.length} ops would fail. Nothing was saved. ${listed}`
  return success(
    `${verdict} ${problems.errors} errors and ${problems.warnings} warnings would remain.`,
    {
      dryRun: true,
      ok: errors.length === 0,
      errors,
      revision: snapshot.revision,
      applied: checked.applied,
      created: checked.created,
      notes: checked.notes,
      counts: countsOf(checked.workspace),
      problems,
      laidOut: 0,
    },
  )
}

export function registerEditTools(server: McpServer, context: McpContext): void {
  server.registerTool(
    'create_agent',
    {
      title: 'Create agent',
      description:
        'Add an agent node. Only "name" is required, but a complete agent needs "description" (when to use it) and "instructions" (its system prompt). It is placed on the canvas automatically unless you pass "position". To build several things at once use apply_ops. Example: {"workflowId":"...","name":"Reviewer","description":"Reviews diffs for bugs.","instructions":"You review code...","color":"blue","icon":"search"}.',
      inputSchema: agentPatchSchema.required({ name: true }).extend({
        workflowId: workflowIdSchema,
        expectedRevision: expectedRevisionSchema,
      }),
      outputSchema: revisionOnly.extend({ agent: itemRefShape }),
      annotations: WRITE_HINTS,
    },
    (args) =>
      runTool(
        context,
        'create_agent',
        { access: 'write', workflowId: args.workflowId },
        async () => {
          const { workflowId, expectedRevision, ...fields } = args
          const op: Op = { op: 'create_agent', ...fields }
          const outcome = await mutateWithOps(context, { workflowId, expectedRevision, ops: [op] })
          const agent = itemOf(firstCreated(outcome))
          return success(`Created agent "${agent.name}" (slug ${agent.slug}).`, {
            agent,
            revision: outcome.summary.revision,
            notes: outcome.applied.notes,
          })
        },
      ),
  )

  server.registerTool(
    'update_agent',
    {
      title: 'Update agent',
      description:
        'Change fields of an agent. "agent" is the id, slug or exact name. "set" holds only the fields to change (name, slug, description, instructions, model, color, icon, tools, position). To change part of a long text, use "edits" instead of resending it: each {oldText, newText, field?} replaces oldText, which must occur exactly once, in "instructions" (default) or "description"; edits run in order after "set", all or nothing. Example: {"workflowId":"...","agent":"reviewer","set":{"model":"opus"},"edits":[{"oldText":"docs/api.md","newText":"docs/contract.md"}]}.',
      inputSchema: z.object({
        workflowId: workflowIdSchema,
        agent: REF,
        set: agentPatchSchema.optional(),
        edits: z.array(agentEditSchema).max(MAX_EDITS_PER_OP).optional(),
        expectedRevision: expectedRevisionSchema,
      }),
      outputSchema: revisionOnly,
      annotations: { ...WRITE_HINTS, idempotentHint: true },
    },
    (args) =>
      runTool(
        context,
        'update_agent',
        { access: 'write', workflowId: args.workflowId },
        async () => {
          const op: Op = { op: 'update_agent', agent: args.agent, set: args.set, edits: args.edits }
          const outcome = await mutateWithOps(context, {
            workflowId: args.workflowId,
            expectedRevision: args.expectedRevision,
            ops: [op],
          })
          return success(`Updated agent "${args.agent}".`, {
            revision: outcome.summary.revision,
            notes: outcome.applied.notes,
          })
        },
      ),
  )

  server.registerTool(
    'delete_agent',
    {
      title: 'Delete agent',
      description:
        'Remove an agent and every skill link and delegation that touches it. The skills themselves stay. Ask the user before deleting. Example: {"workflowId":"...","agent":"linter"}.',
      inputSchema: z.object({
        workflowId: workflowIdSchema,
        agent: REF,
        expectedRevision: expectedRevisionSchema,
      }),
      outputSchema: revisionOnly,
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false },
    },
    (args) =>
      runTool(
        context,
        'delete_agent',
        { access: 'write', workflowId: args.workflowId },
        async () => {
          const op: Op = { op: 'delete_agent', agent: args.agent }
          const outcome = await mutateWithOps(context, {
            workflowId: args.workflowId,
            expectedRevision: args.expectedRevision,
            ops: [op],
          })
          return success(`Deleted agent "${args.agent}".`, {
            revision: outcome.summary.revision,
            notes: outcome.applied.notes,
          })
        },
      ),
  )

  server.registerTool(
    'create_skill',
    {
      title: 'Create skill',
      description:
        'Add a skill node (a SKILL.md with optional supporting files). "description" says when to load it; "instructions" is the SKILL.md body. "files" are extra files such as references/api.md (relative path, up to 3 levels, not SKILL.md). Link it to agents with link_skill. Example: {"workflowId":"...","name":"Code review","description":"Use when reviewing diffs.","instructions":"## Steps\\n1. ...","files":[{"path":"references/checklist.md","content":"..."}]}.',
      inputSchema: skillPatchSchema.required({ name: true }).extend({
        workflowId: workflowIdSchema,
        files: z.array(skillFileSchema).max(20).optional(),
        expectedRevision: expectedRevisionSchema,
      }),
      outputSchema: revisionOnly.extend({ skill: itemRefShape }),
      annotations: WRITE_HINTS,
    },
    (args) =>
      runTool(
        context,
        'create_skill',
        { access: 'write', workflowId: args.workflowId },
        async () => {
          const { workflowId, expectedRevision, ...fields } = args
          const op: Op = { op: 'create_skill', ...fields }
          const outcome = await mutateWithOps(context, { workflowId, expectedRevision, ops: [op] })
          const skill = itemOf(firstCreated(outcome))
          return success(`Created skill "${skill.name}" (slug ${skill.slug}).`, {
            skill,
            revision: outcome.summary.revision,
            notes: outcome.applied.notes,
          })
        },
      ),
  )

  server.registerTool(
    'update_skill',
    {
      title: 'Update skill',
      description:
        'Change a skill. "set" holds fields to change (name, slug, description, instructions, position). "upsertFiles" adds supporting files or overwrites the ones with the same path; "removeFiles" lists paths to delete. To change part of a long text, use "edits": each {oldText, newText, field?, path?} replaces oldText, which must occur exactly once, in "instructions" (the SKILL.md body, default), "description" or the supporting file at "path"; edits run in order after the other changes, all or nothing. For a large file on disk, use create_file_upload instead of "upsertFiles". Example: {"workflowId":"...","skill":"code-review","edits":[{"oldText":"Step 2","newText":"Step 2\\nStep 3"},{"path":"references/api.md","oldText":"GET /a","newText":"GET /b"}],"removeFiles":["old.md"]}.',
      inputSchema: z.object({
        workflowId: workflowIdSchema,
        skill: REF,
        set: skillPatchSchema.optional(),
        upsertFiles: z.array(skillFileSchema).max(20).optional(),
        removeFiles: z.array(z.string()).max(20).optional(),
        edits: z.array(skillEditSchema).max(MAX_EDITS_PER_OP).optional(),
        expectedRevision: expectedRevisionSchema,
      }),
      outputSchema: revisionOnly,
      annotations: { ...WRITE_HINTS, idempotentHint: true },
    },
    (args) =>
      runTool(
        context,
        'update_skill',
        { access: 'write', workflowId: args.workflowId },
        async () => {
          const op: Op = {
            op: 'update_skill',
            skill: args.skill,
            set: args.set,
            upsertFiles: args.upsertFiles,
            removeFiles: args.removeFiles,
            edits: args.edits,
          }
          const outcome = await mutateWithOps(context, {
            workflowId: args.workflowId,
            expectedRevision: args.expectedRevision,
            ops: [op],
          })
          return success(`Updated skill "${args.skill}".`, {
            revision: outcome.summary.revision,
            notes: outcome.applied.notes,
          })
        },
      ),
  )

  server.registerTool(
    'delete_skill',
    {
      title: 'Delete skill',
      description:
        'Remove a skill, its files and the links from agents to it. Ask the user before deleting. Example: {"workflowId":"...","skill":"code-review"}.',
      inputSchema: z.object({
        workflowId: workflowIdSchema,
        skill: REF,
        expectedRevision: expectedRevisionSchema,
      }),
      outputSchema: revisionOnly,
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false },
    },
    (args) =>
      runTool(
        context,
        'delete_skill',
        { access: 'write', workflowId: args.workflowId },
        async () => {
          const op: Op = { op: 'delete_skill', skill: args.skill }
          const outcome = await mutateWithOps(context, {
            workflowId: args.workflowId,
            expectedRevision: args.expectedRevision,
            ops: [op],
          })
          return success(`Deleted skill "${args.skill}".`, {
            revision: outcome.summary.revision,
            notes: outcome.applied.notes,
          })
        },
      ),
  )

  for (const kind of ['link_skill', 'unlink_skill'] as const) {
    const linking = kind === 'link_skill'
    server.registerTool(
      kind,
      {
        title: linking ? 'Link skill to agent' : 'Unlink skill from agent',
        description: linking
          ? 'Give an agent access to a skill (agent -> skill edge). Linking twice is a no-op. Example: {"workflowId":"...","agent":"reviewer","skill":"code-review"}.'
          : 'Remove the access of an agent to a skill. Unlinking something not linked is a no-op. Example: {"workflowId":"...","agent":"reviewer","skill":"code-review"}.',
        inputSchema: z.object({
          workflowId: workflowIdSchema,
          agent: REF,
          skill: REF,
          expectedRevision: expectedRevisionSchema,
        }),
        outputSchema: revisionOnly,
        annotations: { ...WRITE_HINTS, idempotentHint: true },
      },
      (args) =>
        runTool(context, kind, { access: 'write', workflowId: args.workflowId }, async () => {
          const op: Op = { op: kind, agent: args.agent, skill: args.skill }
          const outcome = await mutateWithOps(context, {
            workflowId: args.workflowId,
            expectedRevision: args.expectedRevision,
            ops: [op],
          })
          const verb = linking ? 'Linked' : 'Unlinked'
          return success(`${verb} "${args.skill}" and "${args.agent}".`, {
            revision: outcome.summary.revision,
            notes: outcome.applied.notes,
          })
        }),
    )
  }

  for (const kind of ['add_delegation', 'remove_delegation'] as const) {
    const adding = kind === 'add_delegation'
    server.registerTool(
      kind,
      {
        title: adding ? 'Add delegation' : 'Remove delegation',
        description: adding
          ? 'Make agent "from" delegate to agent "to" (from -> to edge): "from" becomes the orchestrator and "to" its sub-agent; "to" can delegate further, in any depth. Self-delegation and duplicates are not allowed (a duplicate is a no-op). Cycles are allowed but come back in "warnings", and so do chains deeper than a target can run natively. Optional "step" orders the sub-agents of "from" in stages: stage 1 runs first, the same stage may run together, the next stage waits for the previous one (reviewers step 1, conclusion step 2). On an existing delegation only the step changes; null clears it. Example: {"workflowId":"...","from":"orchestrator","to":"reviewer","step":1}.'
          : 'Remove the delegation from -> to. Removing one that does not exist is a no-op. Example: {"workflowId":"...","from":"orchestrator","to":"reviewer"}.',
        inputSchema: z.object({
          workflowId: workflowIdSchema,
          from: REF.describe('Agent that delegates (id, slug or exact name).'),
          to: REF.describe('Agent that receives the delegation.'),
          ...(adding ? { step: delegationStepSchema } : {}),
          expectedRevision: expectedRevisionSchema,
        }),
        outputSchema: revisionOnly.extend({ warnings: z.array(issueShape) }),
        annotations: { ...WRITE_HINTS, idempotentHint: true },
      },
      (args) =>
        runTool(context, kind, { access: 'write', workflowId: args.workflowId }, async () => {
          const step = 'step' in args ? (args.step as number | null | undefined) : undefined
          const op: Op = adding
            ? {
                op: 'delegate',
                from: args.from,
                to: args.to,
                ...(step === undefined ? {} : { step }),
              }
            : { op: 'undelegate', from: args.from, to: args.to }
          const outcome = await mutateWithOps(context, {
            workflowId: args.workflowId,
            expectedRevision: args.expectedRevision,
            ops: [op],
          })
          const warnings = delegationIssues(outcome.workspace)
          const verb = adding ? 'now delegates to' : 'no longer delegates to'
          return success(
            `"${args.from}" ${verb} "${args.to}".${warnings.length > 0 ? ` ${warnings.length} delegation warnings.` : ''}`,
            { revision: outcome.summary.revision, notes: outcome.applied.notes, warnings },
          )
        }),
    )
  }

  server.registerTool(
    'apply_ops',
    {
      title: 'Apply operations',
      description: `Apply many operations in ONE atomic call (all or nothing, up to ${MAX_OPS_PER_BATCH}). Use it to build or reshape a whole team. Ops run in order; label something you create with "ref" and point to it later as "$label". Existing items are referenced by id, slug or exact name. Op names: create_agent, update_agent, delete_agent, create_skill, update_skill, delete_skill, link_skill, unlink_skill, delegate, undelegate, update_workflow. Nodes without "position" are arranged in layers (orchestrator -> sub-agents -> skills) unless autoLayout is false. On failure the error names the op index and nothing is saved. Pass dryRun true to check a batch without saving: every op runs, the ones that fail are skipped, and the answer lists ALL errors (index, op, code, message, candidates) plus the problems the workflow would have. Slugs renamed earlier in the batch resolve to the new slug (with a note); unlink_skill and undelegate of something deleted earlier in the batch are no-ops. update_workflow also sets "inputs" (the team skill parameters) and exportOptions.maxConcurrency (1-16, default 3). Example: {"workflowId":"...","ops":[{"op":"create_agent","ref":"orq","name":"Orchestrator","description":"Plans and delegates.","instructions":"..."},{"op":"create_agent","ref":"rev","name":"Reviewer","description":"Reviews.","instructions":"..."},{"op":"create_skill","ref":"cr","name":"Code review","description":"Use for diffs.","instructions":"..."},{"op":"delegate","from":"$orq","to":"$rev"},{"op":"link_skill","agent":"$rev","skill":"$cr"}]}.`,
      inputSchema: z.object({
        workflowId: workflowIdSchema,
        ops: z.array(opSchema).min(1).max(MAX_OPS_PER_BATCH),
        expectedRevision: expectedRevisionSchema,
        autoLayout: z.boolean().default(true).describe('Place nodes created without a position.'),
        dryRun: z
          .boolean()
          .optional()
          .describe('Check the batch without saving and return every error at once.'),
      }),
      outputSchema: z.object({
        revision: z.number(),
        applied: z.number(),
        created: z.array(
          z.object({
            ref: z.string().optional(),
            kind: z.enum(['agent', 'skill']),
            id: z.string(),
            slug: z.string(),
            name: z.string(),
          }),
        ),
        notes: z.array(z.string()),
        counts: countsShape,
        problems: problemsShape,
        laidOut: z.number(),
        dryRun: z.boolean().optional(),
        ok: z.boolean().optional(),
        errors: z.array(opErrorShape).optional(),
      }),
      annotations: { ...WRITE_HINTS },
    },
    (args) =>
      runTool(context, 'apply_ops', { access: 'write', workflowId: args.workflowId }, async () => {
        if (args.dryRun === true) return dryRunOps(context, args)
        const outcome = await mutateWithOps(context, {
          workflowId: args.workflowId,
          expectedRevision: args.expectedRevision,
          ops: args.ops,
          autoLayout: args.autoLayout,
          batch: true,
        })
        const { workspace, applied, summary } = outcome
        const problems = summarizeProblems(workspace, 20)
        return success(
          `Applied ${applied.applied} ops; revision ${summary.revision}. ${problems.errors} errors and ${problems.warnings} warnings remain (see list_problems).`,
          {
            revision: summary.revision,
            applied: applied.applied,
            created: applied.created,
            notes: applied.notes,
            counts: {
              agents: workspace.agents.length,
              skills: workspace.skills.length,
              links: workspace.links.length,
              delegations: workspace.delegations.length,
            },
            problems,
            laidOut: applied.laidOut,
          },
        )
      }),
  )

  server.registerTool(
    'organize_layout',
    {
      title: 'Organize layout',
      description:
        'Arrange nodes on the canvas in layers: orchestrators on the left, then their sub-agents, then skills. Sub-agents of the same orchestrator are stacked by delegation step (set it with add_delegation or the delegate op), so stage 1 comes first. scope "unplaced" (default) only places nodes still at position 0,0 to the right of the others; "all" re-arranges every node. Example: {"workflowId":"...","scope":"all"}.',
      inputSchema: z.object({
        workflowId: workflowIdSchema,
        scope: z.enum(['unplaced', 'all']).default('unplaced'),
        expectedRevision: expectedRevisionSchema,
      }),
      outputSchema: z.object({ revision: z.number(), moved: z.number() }),
      annotations: { ...WRITE_HINTS, idempotentHint: true },
    },
    (args) =>
      runTool(
        context,
        'organize_layout',
        { access: 'write', workflowId: args.workflowId },
        async () => {
          let moved = 0
          const result = await mutateWorkspace(
            context,
            args.workflowId,
            args.expectedRevision,
            (workspace) => {
              const laid =
                args.scope === 'all'
                  ? organizeAll(workspace)
                  : placeNodes(workspace, unplacedNodeIds(workspace))
              moved = laid.moved
              return ok(laid.workspace)
            },
            `organize_layout ${args.scope}`,
          )
          return success(`Moved ${moved} nodes; revision ${result.summary.revision}.`, {
            revision: result.summary.revision,
            moved,
          })
        },
      ),
  )
}
