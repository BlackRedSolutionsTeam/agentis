import type { ExportTargetId } from '../../types'
import { joinBlocks } from './text'
import type { ExportPlan, PreparedAgent } from '../types'
import {
  boardText,
  centralDispatchText,
  delegationRequestText,
  GUARANTEE_LINE,
  sessionDelegationText,
} from '../team/protocolText'

export function delegationSections(
  agent: PreparedAgent,
  plan: ExportPlan,
  target: ExportTargetId,
): string[] {
  if (!plan.hasDelegation || agent.delegates.length === 0) return []
  if (plan.options.delegationMode === 'sessions') return [sessionDelegationText(agent, plan)]
  const request = delegationRequestText(agent, plan)
  if (target === 'claude-code' && agent.isRoot) return [centralDispatchText(agent, plan), request]
  return [request]
}

export function boardSection(target: ExportTargetId, plan: ExportPlan): string {
  return plan.options.board ? joinBlocks(boardText(), GUARANTEE_LINE[target]) : ''
}

export function agentSections(
  agent: PreparedAgent,
  plan: ExportPlan,
  target: ExportTargetId,
): string[] {
  return [...delegationSections(agent, plan, target), boardSection(target, plan)]
}
