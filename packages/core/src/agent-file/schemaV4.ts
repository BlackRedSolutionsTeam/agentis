import { z } from 'zod'
import { LIMITS } from '../limits'
import { id, isoDate } from './schemaV1'
import { agentFileV3, workspaceV3 } from './schemaV3'

const delegationV4 = z.object({
  id,
  fromAgentId: id,
  toAgentId: id,
  step: z.number().int().min(1).max(LIMITS.delegationStep).optional(),
  createdAt: isoDate,
})

export const workspaceV4 = workspaceV3.extend({
  delegations: z.array(delegationV4).max(LIMITS.delegations),
})

export const agentFileV4 = agentFileV3.extend({
  version: z.literal(4),
  workspace: workspaceV4,
})

export type AgentFileV4 = z.infer<typeof agentFileV4>
