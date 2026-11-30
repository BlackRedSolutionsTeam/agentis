import { z } from 'zod'
import { LIMITS } from '../limits'
import { agentFileV1, id, isoDate, workspaceV1 } from './schemaV1'

const delegationV2 = z.object({ id, fromAgentId: id, toAgentId: id, createdAt: isoDate })

export const workspaceV2 = workspaceV1.extend({
  delegations: z.array(delegationV2).max(LIMITS.delegations),
})

export const agentFileV2 = agentFileV1.extend({
  version: z.literal(2),
  workspace: workspaceV2,
})

export type AgentFileV2 = z.infer<typeof agentFileV2>
