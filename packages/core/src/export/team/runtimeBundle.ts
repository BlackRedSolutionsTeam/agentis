import { CONFIG_PATH, runtimeFiles } from '@agentis/runtime'
import type { ExportTargetId } from '../../types'
import type { ExportFile, ExportPlan } from '../types'
import { buildAgentisConfig, runtimeToolsOf, serializeAgentisConfig } from './agentisConfig'
import { personaFiles } from './personas'

export interface RuntimeBundleInput {
  plan: ExportPlan
  targets: readonly ExportTargetId[]
  workspaceSlug: string
  generatedBy: string
}

export function includesRuntime(plan: ExportPlan): boolean {
  return plan.options.board || plan.hasDelegation
}

export function runtimeBundle(input: RuntimeBundleInput): ExportFile[] {
  const { plan, targets } = input
  if (!includesRuntime(plan)) return []
  const skillsDir = targets.some((id) => id !== 'claude-code') ? '.agents/skills' : '.claude/skills'
  const config = buildAgentisConfig(input)
  const files = runtimeFiles({
    board: plan.options.board,
    sessions: plan.hasDelegation && plan.options.delegationMode === 'sessions',
    tools: runtimeToolsOf(targets),
  })
  return [
    ...files,
    { path: CONFIG_PATH, content: serializeAgentisConfig(config) },
    ...personaFiles(plan, skillsDir),
  ]
}
