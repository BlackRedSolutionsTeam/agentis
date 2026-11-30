import { domainError, type DomainError } from '../errors'
import {
  normalizeDescription,
  normalizeModel,
  normalizeName,
  normalizeTools,
  validateColor,
  validateIcon,
  validateInstructions,
  validatePosition,
  validateSlugFormat,
} from '../fieldRules'
import { err, ok, type Result } from '../result'
import type { Position } from '../types'

export type Step<TDraft, TPatch> = (draft: TDraft, patch: TPatch) => DomainError | null

export interface CommonDraft {
  name: string
  description: string
  instructions: string
  position: Position
}

export interface CommonPatch {
  name?: string
  description?: string
  instructions?: string
  position?: Position
}

export interface SlugDraft {
  slug: string
}

export interface SlugPatch {
  slug?: string
}

export function runSteps<TDraft, TPatch>(
  draft: TDraft,
  patch: TPatch,
  steps: readonly Step<TDraft, TPatch>[],
): Result<TDraft, DomainError> {
  for (const step of steps) {
    const failure = step(draft, patch)
    if (failure !== null) return err(failure)
  }
  return ok(draft)
}

export const applyName: Step<CommonDraft, CommonPatch> = (draft, patch) => {
  if (patch.name === undefined) return null
  const result = normalizeName(patch.name)
  if (!result.ok) return result.error
  draft.name = result.value
  return null
}

export const applyDescription: Step<CommonDraft, CommonPatch> = (draft, patch) => {
  if (patch.description === undefined) return null
  const result = normalizeDescription(patch.description)
  if (!result.ok) return result.error
  draft.description = result.value
  return null
}

export const applyInstructions: Step<CommonDraft, CommonPatch> = (draft, patch) => {
  if (patch.instructions === undefined) return null
  const result = validateInstructions(patch.instructions)
  if (!result.ok) return result.error
  draft.instructions = result.value
  return null
}

export const applyPosition: Step<CommonDraft, CommonPatch> = (draft, patch) => {
  if (patch.position === undefined) return null
  const result = validatePosition(patch.position)
  if (!result.ok) return result.error
  draft.position = result.value
  return null
}

export function applySlug(taken: readonly string[]): Step<SlugDraft, SlugPatch> {
  return (draft, patch) => {
    if (patch.slug === undefined) return null
    const result = validateSlugFormat(patch.slug)
    if (!result.ok) return result.error
    if (taken.includes(result.value)) {
      return domainError('slug-duplicated', `O slug "${result.value}" já está em uso.`, 'slug')
    }
    draft.slug = result.value
    return null
  }
}

export interface AgentOnlyDraft {
  model: string
  tools: string[]
  color: string
  icon: string
}

export interface AgentOnlyPatch {
  model?: string
  tools?: string[]
  color?: string
  icon?: string
}

export const applyModel: Step<AgentOnlyDraft, AgentOnlyPatch> = (draft, patch) => {
  if (patch.model === undefined) return null
  const result = normalizeModel(patch.model)
  if (!result.ok) return result.error
  draft.model = result.value
  return null
}

export const applyTools: Step<AgentOnlyDraft, AgentOnlyPatch> = (draft, patch) => {
  if (patch.tools === undefined) return null
  const result = normalizeTools(patch.tools)
  if (!result.ok) return result.error
  draft.tools = result.value
  return null
}

export const applyColor: Step<AgentOnlyDraft, AgentOnlyPatch> = (draft, patch) => {
  if (patch.color === undefined) return null
  const result = validateColor(patch.color)
  if (!result.ok) return result.error
  draft.color = result.value
  return null
}

export const applyIcon: Step<AgentOnlyDraft, AgentOnlyPatch> = (draft, patch) => {
  if (patch.icon === undefined) return null
  const result = validateIcon(patch.icon)
  if (!result.ok) return result.error
  draft.icon = result.value
  return null
}
