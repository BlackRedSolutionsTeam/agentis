import type { AgentColor, AgentRole, ExportOptions, ExportTargetId, Issue } from '../types'

export interface ExportFile {
  path: string
  content: string
}

export type ExportWarningCode =
  | 'workspace-issue'
  | 'slug-renamed'
  | 'file-skipped'
  | 'size-limit'
  | 'model-shared'
  | 'tools-claude-only'
  | 'delegation-cut'
  | 'tools-extended'
  | 'sessions-tool'
  | 'board-protocol-only'

export interface ExportWarning {
  code: ExportWarningCode
  message: string
  path?: string
  target?: ExportTargetId
}

export interface TargetOutput {
  files: ExportFile[]
  warnings: ExportWarning[]
}

export interface PreparedSkill {
  slug: string
  name: string
  description: string
  instructions: string
  files: ExportFile[]
  agentSlugs: string[]
}

export interface PreparedAgent {
  slug: string
  name: string
  description: string
  instructions: string
  model: string
  tools: string[]
  color: AgentColor
  skills: PreparedSkill[]
  role: AgentRole
  delegates: string[]
  delegateSteps: Record<string, number>
  callers: string[]
  descendants: string[]
  height: number
  level: number
  inCycle: boolean
  isRoot: boolean
  reachable: string[]
  edits: boolean
}

export interface PlanChain {
  root: string
  path: string[]
}

export interface PlanDelegation {
  cycles: string[][]
  chains: PlanChain[]
}

export interface ExportPlan {
  workspaceName: string
  workspaceDescription: string
  agents: PreparedAgent[]
  skills: PreparedSkill[]
  delegation: PlanDelegation
  options: ExportOptions
  roots: string[]
  hasDelegation: boolean
  warnings: ExportWarning[]
}

export interface ExportTarget {
  id: ExportTargetId
  label: string
  description: string
  reads: string
  generate: (plan: ExportPlan) => TargetOutput
}

export interface ExportBundle {
  files: ExportFile[]
  warnings: ExportWarning[]
  targets: ExportTargetId[]
  agentFilePath: string
}

export type ExportError =
  | { code: 'no-targets'; message: string }
  | { code: 'blocked'; message: string; issues: Issue[] }
  | { code: 'path-conflict'; message: string; path: string }
  | { code: 'unsafe-path'; message: string; path: string }
