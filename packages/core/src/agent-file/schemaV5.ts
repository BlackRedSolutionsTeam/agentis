import { z } from 'zod'
import { exportOptionsSchema } from '../exportOptions'
import { workflowInputsSchema } from '../workflowInputs'
import { agentFileV4, workspaceV4 } from './schemaV4'

export const workspaceV5 = workspaceV4.extend({
  exportOptions: exportOptionsSchema,
  inputs: workflowInputsSchema,
})

export const agentFileV5 = agentFileV4.extend({
  version: z.literal(5),
  workspace: workspaceV5,
})

export type AgentFileV5 = z.infer<typeof agentFileV5>
