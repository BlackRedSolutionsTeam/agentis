import { domainError, type DomainError } from '../errors'
import { validateFileContent, validateFilePath } from '../fieldRules'
import { LIMITS } from '../limits'
import { err, ok, type Result } from '../result'
import type { Id, Skill, SkillFile, Workspace } from '../types'
import { systemContext, type Added, type OpContext } from './context'
import { findSkill } from './queries'

export interface NewSkillFileInput {
  path: string
  content?: string
}

export interface SkillFilePatch {
  path?: string
  content?: string
}

function pathTaken(skill: Skill, path: string, exceptFileId?: Id): boolean {
  const lower = path.toLowerCase()
  return skill.files.some((file) => file.id !== exceptFileId && file.path.toLowerCase() === lower)
}

function replaceSkill(ws: Workspace, skill: Skill, now: string): Workspace {
  const updated: Skill = { ...skill, updatedAt: now }
  return {
    ...ws,
    skills: ws.skills.map((item) => (item.id === skill.id ? updated : item)),
    updatedAt: now,
  }
}

function duplicatedPathError(): DomainError {
  return domainError(
    'file-path-duplicated',
    'Já existe um arquivo com esse caminho nesta skill (maiúsculas e minúsculas contam como iguais).',
    'path',
  )
}

export function addSkillFile(
  ws: Workspace,
  skillId: Id,
  input: NewSkillFileInput,
  ctx: OpContext = systemContext,
): Result<Added<SkillFile>, DomainError> {
  const skill = findSkill(ws, skillId)
  if (skill === undefined) return err(domainError('not-found', 'Skill não encontrada.'))
  if (skill.files.length >= LIMITS.filesPerSkill) {
    return err(
      domainError('files-too-many', `Uma skill aceita no máximo ${LIMITS.filesPerSkill} arquivos.`),
    )
  }
  const path = validateFilePath(input.path)
  if (!path.ok) return path
  if (pathTaken(skill, path.value)) return err(duplicatedPathError())
  const content = validateFileContent(input.content ?? '')
  if (!content.ok) return content
  const file: SkillFile = { id: ctx.newId(), path: path.value, content: content.value }
  const workspace = replaceSkill(ws, { ...skill, files: [...skill.files, file] }, ctx.now())
  return ok({ workspace, item: file })
}

export function updateSkillFile(
  ws: Workspace,
  skillId: Id,
  fileId: Id,
  patch: SkillFilePatch,
  ctx: OpContext = systemContext,
): Result<Workspace, DomainError> {
  const skill = findSkill(ws, skillId)
  const current = skill?.files.find((file) => file.id === fileId)
  if (skill === undefined || current === undefined) {
    return err(domainError('not-found', 'Arquivo não encontrado.'))
  }
  const next: SkillFile = { ...current }
  if (patch.path !== undefined) {
    const path = validateFilePath(patch.path)
    if (!path.ok) return path
    if (pathTaken(skill, path.value, fileId)) return err(duplicatedPathError())
    next.path = path.value
  }
  if (patch.content !== undefined) {
    const content = validateFileContent(patch.content)
    if (!content.ok) return content
    next.content = content.value
  }
  const files = skill.files.map((file) => (file.id === fileId ? next : file))
  return ok(replaceSkill(ws, { ...skill, files }, ctx.now()))
}

export function removeSkillFile(
  ws: Workspace,
  skillId: Id,
  fileId: Id,
  ctx: OpContext = systemContext,
): Result<Workspace, DomainError> {
  const skill = findSkill(ws, skillId)
  if (skill === undefined || !skill.files.some((file) => file.id === fileId)) {
    return err(domainError('not-found', 'Arquivo não encontrado.'))
  }
  const files = skill.files.filter((file) => file.id !== fileId)
  return ok(replaceSkill(ws, { ...skill, files }, ctx.now()))
}
