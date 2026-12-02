import { z } from 'zod'
import { exportOptionsSchema } from '../exportOptions'
import { agentFileV2, workspaceV2 } from './schemaV2'

export const workspaceV3 = workspaceV2.extend({
  exportOptions: exportOptionsSchema.omit({ maxConcurrency: true }),
})

export const agentFileV3 = agentFileV2.extend({
  version: z.literal(3),
  workspace: workspaceV3,
})

export type AgentFileV3 = z.infer<typeof agentFileV3>
