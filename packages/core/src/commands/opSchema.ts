import { z } from 'zod'
import { exportOptionsPatchSchema } from '../exportOptions'
import { workflowInputSchema } from '../workflowInputs'
import { LIMITS, WORKFLOW_INPUT_LIMITS } from '../limits'
import { AGENT_COLORS, AGENT_ICONS } from '../types'

export const MAX_OPS_PER_BATCH = 200
export const REF_PATTERN = /^[A-Za-z][A-Za-z0-9_-]{0,39}$/

const itemRef = z
  .string()
  .min(1)
  .max(LIMITS.name)
  .describe(
    'Id, slug or exact name of an existing item, or "$ref" for an item created earlier in the same batch.',
  )

const batchRef = z
  .string()
  .regex(REF_PATTERN)
  .describe('Optional label for the new item. Later ops in the batch point to it as "$label".')

const position = z
  .object({ x: z.number().finite(), y: z.number().finite() })
  .describe('Canvas position in pixels. Leave it out to let autoLayout place the node.')

const agentFields = z.object({
  name: z.string().min(1).max(LIMITS.name).describe('Display name, 1 to 80 characters.'),
  slug: z
    .string()
    .max(LIMITS.slug)
    .describe('Optional kebab-case id. Generated from the name when omitted.'),
  description: z
    .string()
    .max(LIMITS.description)
    .describe('One or two sentences saying when this agent should be used.'),
  instructions: z
    .string()
    .max(LIMITS.instructions)
    .describe('The agent system prompt, in Markdown.'),
  model: z
    .string()
    .max(LIMITS.model)
    .describe('Model alias such as "sonnet". Empty keeps the default.'),
  color: z.enum(AGENT_COLORS),
  icon: z.enum(AGENT_ICONS),
  tools: z
    .array(z.string().min(1).max(LIMITS.toolName))
    .max(LIMITS.toolsPerAgent)
    .describe('Allowed tool names, for example ["Read", "Grep"]. Empty means no restriction.'),
  position,
})

export const skillFileSchema = z.object({
  path: z
    .string()
    .max(LIMITS.filePath)
    .describe('Relative path with up to 3 levels, for example "references/api.md". Not SKILL.md.'),
  content: z.string().max(LIMITS.fileContent),
})

const skillFields = z.object({
  name: z.string().min(1).max(LIMITS.name),
  slug: z.string().max(LIMITS.slug),
  description: z.string().max(LIMITS.description).describe('Says when the skill should be loaded.'),
  instructions: z
    .string()
    .max(LIMITS.instructions)
    .describe('SKILL.md body in Markdown, ideally under 500 lines.'),
  position,
})

export const agentPatchSchema = agentFields.partial()
export const skillPatchSchema = skillFields.partial()

export const MAX_EDITS_PER_OP = 50

const editTexts = {
  oldText: z
    .string()
    .min(1)
    .max(LIMITS.fileContent)
    .describe('Exact text to replace. It must occur exactly once in the target.'),
  newText: z.string().max(LIMITS.fileContent).describe('Replacement text; empty deletes oldText.'),
}

const editField = z
  .enum(['instructions', 'description'])
  .optional()
  .describe('Field to edit. Defaults to "instructions".')

export const agentEditSchema = z.object({ ...editTexts, field: editField })

export const skillEditSchema = z.object({
  ...editTexts,
  field: editField,
  path: z
    .string()
    .max(LIMITS.filePath)
    .optional()
    .describe(
      'Supporting file to edit, for example "references/api.md". Takes the place of field.',
    ),
})

const agentEdits = z
  .array(agentEditSchema)
  .max(MAX_EDITS_PER_OP)
  .optional()
  .describe('Partial text replacements, applied in order after "set". All or nothing.')

const skillEdits = z
  .array(skillEditSchema)
  .max(MAX_EDITS_PER_OP)
  .optional()
  .describe('Partial text replacements, applied in order after "set" and the file changes.')

const createAgentOp = agentFields
  .partial()
  .required({ name: true })
  .extend({ op: z.literal('create_agent'), ref: batchRef.optional() })

const updateAgentOp = z.object({
  op: z.literal('update_agent'),
  agent: itemRef,
  set: agentPatchSchema.optional().describe('Only the fields to change.'),
  edits: agentEdits,
})

const deleteAgentOp = z.object({
  op: z.literal('delete_agent'),
  agent: itemRef,
})

const createSkillOp = skillFields
  .partial()
  .required({ name: true })
  .extend({
    op: z.literal('create_skill'),
    ref: batchRef.optional(),
    files: z.array(skillFileSchema).max(LIMITS.filesPerSkill).optional(),
  })

const updateSkillOp = z.object({
  op: z.literal('update_skill'),
  skill: itemRef,
  set: skillPatchSchema.optional().describe('Only the fields to change.'),
  upsertFiles: z
    .array(skillFileSchema)
    .max(LIMITS.filesPerSkill)
    .optional()
    .describe('Supporting files to add, or to overwrite when the path already exists.'),
  removeFiles: z.array(z.string()).max(LIMITS.filesPerSkill).optional(),
  edits: skillEdits,
})

const deleteSkillOp = z.object({
  op: z.literal('delete_skill'),
  skill: itemRef,
})

const linkSkillOp = z.object({
  op: z.literal('link_skill'),
  agent: itemRef,
  skill: itemRef,
})

const unlinkSkillOp = z.object({
  op: z.literal('unlink_skill'),
  agent: itemRef,
  skill: itemRef,
})

export const delegationStepSchema = z
  .number()
  .int()
  .min(1)
  .max(LIMITS.delegationStep)
  .nullable()
  .optional()
  .describe(
    `Stage (1-${LIMITS.delegationStep}) among the sub-agents of "from": lower stages run first, sub-agents with the same stage form one stage and may run together. null clears it. On a delegation that already exists, only the stage changes.`,
  )

const delegateOp = z.object({
  op: z.literal('delegate'),
  from: itemRef.describe('Agent that calls the sub-agent (orchestrator).'),
  to: itemRef.describe('Agent that receives the delegation (sub-agent).'),
  step: delegationStepSchema,
})

const undelegateOp = z.object({
  op: z.literal('undelegate'),
  from: itemRef,
  to: itemRef,
})

const updateWorkflowOp = z.object({
  op: z.literal('update_workflow'),
  set: z.object({
    name: z.string().min(1).max(LIMITS.name).optional(),
    description: z.string().max(LIMITS.workspaceDescription).optional(),
    exportOptions: exportOptionsPatchSchema
      .optional()
      .describe(
        'Delegation options stored with the workflow, partial: delegationMode (central|sessions), board, maxDepth (2-10), sessionTimeoutMinutes (1-60), allowedCommands, codexSandboxNetwork, maxConcurrency (1-16, default 3: how many agents of the same step the orchestrator runs at once).',
      ),
    inputs: z
      .array(workflowInputSchema)
      .max(WORKFLOW_INPUT_LIMITS.max)
      .optional()
      .describe(
        'Parameters of the team skill (/agentis:<name> --name=value), up to 20. Replaces the whole list; send [] to clear. Names are unique.',
      ),
  }),
})

export const opSchema = z.discriminatedUnion('op', [
  createAgentOp,
  updateAgentOp,
  deleteAgentOp,
  createSkillOp,
  updateSkillOp,
  deleteSkillOp,
  linkSkillOp,
  unlinkSkillOp,
  delegateOp,
  undelegateOp,
  updateWorkflowOp,
])

export type Op = z.infer<typeof opSchema>
export type OpName = Op['op']
export type AgentPatchInput = z.infer<typeof agentPatchSchema>
export type SkillPatchInput = z.infer<typeof skillPatchSchema>
export type SkillFileInput = z.infer<typeof skillFileSchema>
export type AgentEditInput = z.infer<typeof agentEditSchema>
export type SkillEditInput = z.infer<typeof skillEditSchema>
