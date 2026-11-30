import { z } from 'zod'
import { AGENT_FILE_FORMAT, LIMITS, SKILL_FILE_PATH_PATTERN, SLUG_PATTERN } from '../limits'
import { AGENT_COLORS, AGENT_ICONS } from '../types'

export const id = z.string().min(1).max(64)
export const isoDate = z.iso.datetime({ offset: true })
const slug = z.string().min(1).max(LIMITS.slug).regex(SLUG_PATTERN)
const name = z.string().trim().min(1).max(LIMITS.name)
const description = z.string().max(LIMITS.description)
const instructions = z.string().max(LIMITS.instructions)
const position = z.object({ x: z.number(), y: z.number() })

const agentV1 = z.object({
  id,
  slug,
  name,
  description,
  instructions,
  model: z.string().max(LIMITS.model).default(''),
  tools: z
    .array(
      z
        .string()
        .min(1)
        .max(LIMITS.toolName)
        .regex(/^[^,]+$/),
    )
    .max(LIMITS.toolsPerAgent)
    .default([]),
  color: z.enum(AGENT_COLORS),
  icon: z.enum(AGENT_ICONS).catch('bot'),
  position,
  createdAt: isoDate,
  updatedAt: isoDate,
})

const skillFileV1 = z.object({
  id,
  path: z
    .string()
    .min(1)
    .max(LIMITS.filePath)
    .regex(SKILL_FILE_PATH_PATTERN)
    .refine((path) => path.toLowerCase() !== 'skill.md'),
  content: z.string().max(LIMITS.fileContent),
})

const skillV1 = z.object({
  id,
  slug,
  name,
  description,
  instructions,
  files: z.array(skillFileV1).max(LIMITS.filesPerSkill).default([]),
  position,
  createdAt: isoDate,
  updatedAt: isoDate,
})

const linkV1 = z.object({ id, agentId: id, skillId: id, createdAt: isoDate })

export const workspaceV1 = z.object({
  id,
  name,
  description: z.string().max(LIMITS.workspaceDescription).default(''),
  agents: z.array(agentV1).max(LIMITS.agents),
  skills: z.array(skillV1).max(LIMITS.skills),
  links: z.array(linkV1).max(LIMITS.links),
  viewport: z
    .object({ x: z.number(), y: z.number(), zoom: z.number().positive() })
    .default({ x: 0, y: 0, zoom: 1 }),
  createdAt: isoDate,
  updatedAt: isoDate,
})

export const agentFileV1 = z.object({
  format: z.literal(AGENT_FILE_FORMAT),
  version: z.literal(1),
  savedAt: isoDate,
  app: z.object({ name: z.string(), version: z.string() }),
  workspace: workspaceV1,
})

export type AgentFileV1 = z.infer<typeof agentFileV1>
