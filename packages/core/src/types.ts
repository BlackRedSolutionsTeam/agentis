export const AGENT_COLORS = [
  'red',
  'blue',
  'green',
  'yellow',
  'purple',
  'orange',
  'pink',
  'cyan',
] as const
export type AgentColor = (typeof AGENT_COLORS)[number]

export const AGENT_ICONS = [
  'bot',
  'brain',
  'sparkles',
  'code',
  'shield-check',
  'search',
  'pen-tool',
  'database',
  'server',
  'bug',
  'rocket',
  'book-open',
  'message-square',
  'git-branch',
  'terminal',
  'palette',
  'chart-line',
  'file-text',
  'wrench',
  'globe',
  'lock',
  'cpu',
  'zap',
  'compass',
] as const
export type AgentIcon = (typeof AGENT_ICONS)[number]

export type Id = string

export interface Position {
  x: number
  y: number
}

export interface Viewport {
  x: number
  y: number
  zoom: number
}

export interface Agent {
  id: Id
  slug: string
  name: string
  description: string
  instructions: string
  model: string
  tools: string[]
  color: AgentColor
  icon: AgentIcon
  position: Position
  createdAt: string
  updatedAt: string
}

export interface SkillFile {
  id: Id
  path: string
  content: string
}

export interface Skill {
  id: Id
  slug: string
  name: string
  description: string
  instructions: string
  files: SkillFile[]
  position: Position
  createdAt: string
  updatedAt: string
}

export interface Link {
  id: Id
  agentId: Id
  skillId: Id
  createdAt: string
}

export interface Delegation {
  id: Id
  fromAgentId: Id
  toAgentId: Id
  step?: number
  createdAt: string
}

export type DelegationMode = 'central' | 'sessions'

export interface ExportOptions {
  delegationMode: DelegationMode
  board: boolean
  maxDepth: number
  sessionTimeoutMinutes: number
  allowedCommands: string[]
  codexSandboxNetwork: boolean
  maxConcurrency: number
}

export interface WorkflowInput {
  name: string
  description: string
  required: boolean
  example: string
}

export type AgentRole = 'orchestrator' | 'subagent' | 'agent'

export interface Workspace {
  id: Id
  name: string
  description: string
  agents: Agent[]
  skills: Skill[]
  links: Link[]
  delegations: Delegation[]
  exportOptions: ExportOptions
  inputs: WorkflowInput[]
  viewport: Viewport
  createdAt: string
  updatedAt: string
}

export interface WorkspaceSummary {
  id: Id
  name: string
  agentCount: number
  skillCount: number
  linkCount: number
  delegationCount: number
  updatedAt: string
}

export type IssueSeverity = 'error' | 'warning'

export type IssueCode =
  | 'description-missing'
  | 'instructions-missing'
  | 'skill-too-long'
  | 'skill-orphan'
  | 'agent-too-many-skills'
  | 'slug-duplicated'
  | 'limit-exceeded'
  | 'delegation-cycle'
  | 'delegation-cut'
  | 'workspace-empty'
  | 'nested-delegation'
  | 'fan-in-conclusion'
  | 'large-reference'
  | 'heavy-agent-prompt'

export interface IssueTarget {
  kind: 'agent' | 'skill' | 'workspace'
  id: Id
  field?: string
}

export interface Issue {
  code: IssueCode
  severity: IssueSeverity
  message: string
  target: IssueTarget
}
