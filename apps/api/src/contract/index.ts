import { AGENT_COLORS, type AgentColor } from '@agentis/core'
import { z } from 'zod'

export const API_LIMITS = {
  workflowsPerUser: 200,
  storageBytesPerUser: 100 * 1024 * 1024,
  bigBodyBytes: 1024 * 1024,
  bigWritesPerHour: 30,
  activeMcpTokensPerUser: 20,
  listMaxLimit: 100,
  listDefaultLimit: 48,
  thumbnailMaxNodes: 80,
  thumbnailMaxEdges: 160,
  thumbnailScale: 1000,
  tokenNameMax: 80,
  restoreWindowMinutes: 60,
  projectWritesPerHour: 60,
  moveMaxWorkflows: 100,
  jsonBodyBytes: 64 * 1024,
  documentBodyBytes: 20 * 1024 * 1024 + 64 * 1024,
} as const

export const MCP_TOKEN_EXPIRY_DAYS = [7, 30, 90, 365] as const

export const PROBLEM_CODES = [
  'unauthorized',
  'forbidden_origin',
  'insufficient_scope',
  'not_found',
  'revision_conflict',
  'workflow_limit',
  'storage_quota',
  'token_limit',
  'project_name_taken',
  'project_limit',
  'document_too_large',
  'unsupported_media_type',
  'validation_failed',
  'invalid_document',
  'invalid_agent_file',
  'document_id_mismatch',
  'rate_limited',
  'internal',
] as const

export type ProblemCode = (typeof PROBLEM_CODES)[number]

export interface FieldProblem {
  field: string
  code: string
  message: string
}

export interface RevisionHead {
  revision: number
  updatedAt: string
  lastEditSource: 'web' | 'mcp' | 'import'
}

export interface Problem {
  type: string
  title: string
  status: number
  detail: string
  code: ProblemCode
  requestId: string
  errors?: FieldProblem[]
  current?: RevisionHead
}

export interface ThumbnailNodeDto {
  x: number
  y: number
  kind: 'agent' | 'skill'
}

export interface ThumbnailEdgeDto {
  from: number
  to: number
  kind: 'skill' | 'delegation'
}

export interface ThumbnailDto {
  nodes: ThumbnailNodeDto[]
  edges: ThumbnailEdgeDto[]
}

export interface WorkflowSummary {
  id: string
  name: string
  description: string
  agentCount: number
  skillCount: number
  linkCount: number
  delegationCount: number
  revision: number
  createdAt: string
  updatedAt: string
  lastEditSource: 'web' | 'mcp' | 'import'
  thumbnail: ThumbnailDto | null
  projectId: string | null
}

export interface ProjectSummary {
  id: string
  name: string
  color: AgentColor
  position: number
  workflowCount: number
  createdAt: string
  updatedAt: string
}

export interface ProjectList {
  items: ProjectSummary[]
  unassignedCount: number
}

export interface ProjectDeleted {
  movedWorkflowIds: string[]
  restorableUntil: string
}

export interface MoveWorkflowsResult {
  moved: number
}

export interface StorageUsage {
  bytes: number
  limitBytes: number
}

export interface WorkflowList {
  usage: StorageUsage
  items: WorkflowSummary[]
  total: number
  limit: number
  offset: number
}

export interface PublicConfig {
  providers: { google: boolean; github: boolean }
  mcpUrl: string
  limits: { storageBytesPerUser: number; workflowsPerUser: number }
  emailVerificationRequired: boolean
  password: { minLength: number; maxLength: number }
}

export const SORT_FIELDS = ['updated', 'created', 'name'] as const
export const SORT_ORDERS = ['asc', 'desc'] as const

const workflowName = z.string().trim().min(1).max(80)
const revision = z.number().int().min(1)
const projectName = z.string().trim().min(1).max(80)
const projectColor = z.enum(AGENT_COLORS)

export const PROJECT_FILTER_NONE = 'none'

export const listWorkflowsQuery = z.object({
  q: z.string().trim().max(100).optional(),
  sort: z.enum(SORT_FIELDS).default('updated'),
  order: z.enum(SORT_ORDERS).default('desc'),
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(API_LIMITS.listMaxLimit)
    .default(API_LIMITS.listDefaultLimit),
  offset: z.coerce.number().int().min(0).default(0),
  project: z.union([z.literal(PROJECT_FILTER_NONE), z.uuid()]).optional(),
})

export type ListWorkflowsQuery = z.infer<typeof listWorkflowsQuery>

export const createWorkflowBody = z.object({
  name: workflowName.optional(),
  example: z.boolean().optional(),
  projectId: z.uuid().nullable().optional(),
})

export const importWorkflowQuery = z.object({
  project: z.uuid().optional(),
})

export const saveWorkflowBody = z.object({
  revision,
  document: z.record(z.string(), z.unknown()),
})

export const patchWorkflowBody = z
  .object({
    name: workflowName.optional(),
    description: z.string().max(500).optional(),
    revision: revision.optional(),
    projectId: z.uuid().nullable().optional(),
  })
  .refine(
    (body) =>
      body.name !== undefined || body.description !== undefined || body.projectId !== undefined,
    { message: 'Informe name, description ou projectId.' },
  )

export const moveWorkflowsBody = z.object({
  workflowIds: z.array(z.uuid()).min(1).max(API_LIMITS.moveMaxWorkflows),
  projectId: z.uuid().nullable(),
})

export const createProjectBody = z.object({
  name: projectName,
  color: projectColor.optional(),
})

export const patchProjectBody = z
  .object({
    name: projectName.optional(),
    color: projectColor.optional(),
    after: z.uuid().nullable().optional(),
  })
  .refine(
    (body) => body.name !== undefined || body.color !== undefined || body.after !== undefined,
    { message: 'Informe name, color ou after.' },
  )

export const duplicateWorkflowBody = z.object({ name: workflowName.optional() })

export const idParam = z.object({ id: z.uuid() })

export const createMcpTokenBody = z.object({
  name: z.string().trim().min(1).max(API_LIMITS.tokenNameMax),
  scope: z.enum(['read', 'write']),
  expiresInDays: z.union(MCP_TOKEN_EXPIRY_DAYS.map((days) => z.literal(days))),
})

export type CreateMcpTokenBody = z.infer<typeof createMcpTokenBody>

export interface McpTokenItem {
  id: string
  name: string
  prefix: string
  scope: 'read' | 'write'
  createdAt: string
  expiresAt: string
  lastUsedAt: string | null
  lastUsedClient: string | null
}

export interface McpTokenCreated {
  token: string
  item: McpTokenItem
}

export interface WorkflowUpdatedEvent {
  revision: number
  updatedAt: string
  source: 'web' | 'mcp' | 'import'
  clientId?: string
  clientName?: string
}

export interface WorkflowDetail {
  id: string
  revision: number
  updatedAt: string
  document: unknown
  migratedFrom?: number
}

export interface SaveWorkflowResult {
  revision: number
  updatedAt: string
  summary: WorkflowSummary
}

export interface ImportWorkflowResult {
  summary: WorkflowSummary
  migratedFrom?: number
}
