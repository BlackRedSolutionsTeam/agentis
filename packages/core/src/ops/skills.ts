import { domainError, type DomainError } from '../errors'
import { LIMITS } from '../limits'
import { err, ok, type Result } from '../result'
import { slugify, uniqueSlug } from '../slug'
import type { Id, Skill, Workspace } from '../types'
import { systemContext, type Added, type OpContext } from './context'
import {
  applyDescription,
  applyInstructions,
  applyName,
  applyPosition,
  applySlug,
  runSteps,
  type CommonDraft,
  type CommonPatch,
  type SlugDraft,
  type SlugPatch,
  type Step,
} from './patchSteps'
import { findSkill, skillSlugs } from './queries'

export type SkillPatch = CommonPatch & SlugPatch
export type NewSkillInput = Omit<SkillPatch, 'slug'>

export const DEFAULT_SKILL_NAME = 'Nova skill'
const DEFAULT_SKILL_SLUG = 'skill'

type SkillDraft = Skill & CommonDraft & SlugDraft

function stepsFor(taken: readonly string[]): Step<SkillDraft, SkillPatch>[] {
  return [applyName, applyDescription, applyInstructions, applyPosition, applySlug(taken)]
}

export function addSkill(
  ws: Workspace,
  input: NewSkillInput = {},
  ctx: OpContext = systemContext,
): Result<Added<Skill>, DomainError> {
  if (ws.skills.length >= LIMITS.skills) {
    return err(domainError('limit-skills', `O workspace aceita no máximo ${LIMITS.skills} skills.`))
  }
  const now = ctx.now()
  const name = input.name ?? DEFAULT_SKILL_NAME
  const base: Skill = {
    id: ctx.newId(),
    slug: uniqueSlug(slugify(name, DEFAULT_SKILL_SLUG), skillSlugs(ws)),
    name: DEFAULT_SKILL_NAME,
    description: '',
    instructions: '',
    files: [],
    position: { x: 0, y: 0 },
    createdAt: now,
    updatedAt: now,
  }
  const built = runSteps<SkillDraft, SkillPatch>(base, { ...input, name }, stepsFor([]))
  if (!built.ok) return built
  const skill = built.value
  return ok({ workspace: { ...ws, skills: [...ws.skills, skill], updatedAt: now }, item: skill })
}

export function updateSkill(
  ws: Workspace,
  id: Id,
  patch: SkillPatch,
  ctx: OpContext = systemContext,
): Result<Workspace, DomainError> {
  const current = findSkill(ws, id)
  if (current === undefined) return err(domainError('not-found', 'Skill não encontrada.'))
  const now = ctx.now()
  const built = runSteps<SkillDraft, SkillPatch>(
    { ...current },
    patch,
    stepsFor(skillSlugs(ws, id)),
  )
  if (!built.ok) return built
  const updated: Skill = { ...built.value, updatedAt: now }
  return ok({
    ...ws,
    skills: ws.skills.map((skill) => (skill.id === id ? updated : skill)),
    updatedAt: now,
  })
}

export function removeSkill(
  ws: Workspace,
  id: Id,
  ctx: OpContext = systemContext,
): Result<Workspace, DomainError> {
  if (findSkill(ws, id) === undefined) return err(domainError('not-found', 'Skill não encontrada.'))
  return ok({
    ...ws,
    skills: ws.skills.filter((skill) => skill.id !== id),
    links: ws.links.filter((link) => link.skillId !== id),
    updatedAt: ctx.now(),
  })
}
