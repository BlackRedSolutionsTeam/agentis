import { z } from 'zod'
import { AGENT_COLORS } from '../types'

const thumbNode = z.object({
  x: z.number(),
  y: z.number(),
  kind: z.enum(['agent', 'skill']),
})

const thumbEdge = z.object({
  from: z.number().int(),
  to: z.number().int(),
  kind: z.enum(['skill', 'delegation']),
})

export const THUMBNAIL_SCALE = 1000

export const thumbnailSchema = z.object({
  nodes: z.array(thumbNode),
  edges: z.array(thumbEdge),
})

export type Thumbnail = z.infer<typeof thumbnailSchema>
export type ThumbNode = z.infer<typeof thumbNode>
export type ThumbEdge = z.infer<typeof thumbEdge>

export const editSourceSchema = z.enum(['web', 'mcp', 'import', 'community'])
export type EditSource = z.infer<typeof editSourceSchema>

export const communityRefSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('source'), listingId: z.string(), shared: z.boolean() }),
  z.object({ kind: z.literal('copy'), listingId: z.string(), following: z.boolean() }),
])

export type CommunityRef = z.infer<typeof communityRefSchema>

export const workflowSummarySchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string().default(''),
  agentCount: z.number().int(),
  skillCount: z.number().int(),
  linkCount: z.number().int(),
  delegationCount: z.number().int().default(0),
  revision: z.number().int(),
  createdAt: z.string(),
  updatedAt: z.string(),
  lastEditSource: editSourceSchema.default('web'),
  thumbnail: thumbnailSchema.nullable().catch(null),
  projectId: z.string().nullable().default(null),
  community: communityRefSchema.nullable().optional(),
})

export type WorkflowSummary = z.infer<typeof workflowSummarySchema>

export const storageUsageSchema = z.object({
  bytes: z.number(),
  limitBytes: z.number(),
})

export type StorageUsage = z.infer<typeof storageUsageSchema>

export const workflowListSchema = z.object({
  usage: storageUsageSchema.optional(),
  items: z.array(workflowSummarySchema),
  total: z.number().int(),
  limit: z.number().int(),
  offset: z.number().int(),
})

export type WorkflowList = z.infer<typeof workflowListSchema>

export const workflowDetailSchema = z.object({
  id: z.string(),
  revision: z.number().int(),
  updatedAt: z.string(),
  document: z.unknown(),
  migratedFrom: z.number().int().optional(),
})

export type WorkflowDetail = z.infer<typeof workflowDetailSchema>

export const workflowHeadSchema = z.object({
  revision: z.number().int(),
  updatedAt: z.string(),
  lastEditSource: editSourceSchema.default('web'),
})

export type WorkflowHead = z.infer<typeof workflowHeadSchema>

export const saveResultSchema = z.object({
  revision: z.number().int(),
  updatedAt: z.string(),
  summary: workflowSummarySchema.optional(),
})

export type SaveResult = z.infer<typeof saveResultSchema>

export const workflowMoveResultSchema = z.object({ moved: z.number().int() })

export type WorkflowMoveResult = z.infer<typeof workflowMoveResultSchema>

export const projectSummarySchema = z.object({
  id: z.string(),
  name: z.string(),
  color: z.enum(AGENT_COLORS),
  position: z.number(),
  workflowCount: z.number().int(),
  createdAt: z.string(),
  updatedAt: z.string(),
})

export type ProjectSummary = z.infer<typeof projectSummarySchema>

export const projectListSchema = z.object({
  items: z.array(projectSummarySchema),
  unassignedCount: z.number().int(),
})

export type ProjectList = z.infer<typeof projectListSchema>

export const projectDeletedSchema = z.object({
  movedWorkflowIds: z.array(z.string()),
  restorableUntil: z.string(),
})

export type ProjectDeleted = z.infer<typeof projectDeletedSchema>

export const WORKFLOW_SORTS = ['updated', 'created', 'name'] as const
export type WorkflowSort = (typeof WORKFLOW_SORTS)[number]
export type SortOrder = 'asc' | 'desc'

export const configSchema = z.object({
  providers: z.object({ google: z.boolean(), github: z.boolean() }),
  mcpUrl: z.string(),
  limits: z.object({ storageBytesPerUser: z.number(), workflowsPerUser: z.number() }).optional(),
  emailVerificationRequired: z.boolean().default(false),
  password: z
    .object({ minLength: z.number().int(), maxLength: z.number().int() })
    .default({ minLength: 8, maxLength: 128 }),
  captchaSiteKey: z.string().nullable().default(null),
})

export type AppConfig = z.infer<typeof configSchema>

export const TOKEN_SCOPES = ['read', 'write'] as const
export type TokenScope = (typeof TOKEN_SCOPES)[number]

export const TOKEN_VALIDITIES = [7, 30, 90, 365] as const
export type TokenValidity = (typeof TOKEN_VALIDITIES)[number]

export const mcpTokenSchema = z.object({
  id: z.string(),
  name: z.string(),
  prefix: z.string(),
  scope: z.enum(TOKEN_SCOPES),
  createdAt: z.string(),
  expiresAt: z.string(),
  lastUsedAt: z.string().nullable(),
  lastUsedClient: z.string().nullable().default(null),
})

export type McpToken = z.infer<typeof mcpTokenSchema>

export const mcpTokenListSchema = z.object({ items: z.array(mcpTokenSchema) })

export const mcpTokenCreatedSchema = z.object({ token: z.string(), item: mcpTokenSchema })

export type McpTokenCreated = z.infer<typeof mcpTokenCreatedSchema>

export const revisionConflictSchema = z.object({
  revision: z.number().int(),
  updatedAt: z.string(),
  lastEditSource: editSourceSchema.default('web'),
})

export type RevisionConflict = z.infer<typeof revisionConflictSchema>

export const remoteEventSchema = z.object({
  revision: z.number().int(),
  updatedAt: z.string().optional(),
  source: editSourceSchema.default('web'),
  clientId: z.string().optional(),
  clientName: z.string().optional(),
})

export type RemoteEvent = z.infer<typeof remoteEventSchema>

export const COMMUNITY_SORTS = ['stars', 'recent'] as const
export type CommunitySort = (typeof COMMUNITY_SORTS)[number]

export const COMMUNITY_PROBLEM_CODES = [
  'workflow_linked',
  'already_imported',
  'own_listing',
  'listing_empty',
] as const
export type CommunityProblemCode = (typeof COMMUNITY_PROBLEM_CODES)[number]

export const alreadyImportedProblemSchema = z.object({
  code: z.literal('already_imported'),
  workflowId: z.string(),
})

export const communityStatusSchema = z.object({
  listingId: z.string(),
  shared: z.boolean(),
  starCount: z.number().int(),
  copyCount: z.number().int(),
  sharedAt: z.string(),
})

export type CommunityStatus = z.infer<typeof communityStatusSchema>

export const communityStatusResultSchema = communityStatusSchema.nullable()

export const communityListingSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string(),
  author: z.object({ name: z.string() }),
  starCount: z.number().int(),
  copyCount: z.number().int(),
  agentCount: z.number().int(),
  skillCount: z.number().int(),
  thumbnail: thumbnailSchema.nullable().catch(null),
  sharedAt: z.string(),
  updatedAt: z.string(),
  starredByMe: z.boolean(),
  mine: z.boolean(),
  myCopyId: z.string().nullable(),
})

export type CommunityListing = z.infer<typeof communityListingSchema>

export const communityListingPageSchema = z.object({
  items: z.array(communityListingSchema),
  total: z.number().int(),
  limit: z.number().int(),
  offset: z.number().int(),
})

export type CommunityListingPage = z.infer<typeof communityListingPageSchema>

export const communityListingDetailSchema = communityListingSchema.extend({
  agents: z.array(
    z.object({
      name: z.string(),
      description: z.string(),
      role: z.enum(['orchestrator', 'subagent', 'agent']),
    }),
  ),
  skills: z.array(z.object({ name: z.string(), description: z.string() })),
  delegationCount: z.number().int(),
})

export type CommunityListingDetail = z.infer<typeof communityListingDetailSchema>

export const communityStarResultSchema = z.object({
  starred: z.boolean(),
  starCount: z.number().int(),
})

export type CommunityStarResult = z.infer<typeof communityStarResultSchema>

export * from './live'
