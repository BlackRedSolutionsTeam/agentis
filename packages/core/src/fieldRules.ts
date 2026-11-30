import { domainError, type DomainError } from './errors'
import { LIMITS, SKILL_FILE_PATH_PATTERN, SLUG_PATTERN } from './limits'
import { err, ok, type Result } from './result'
import { AGENT_COLORS, AGENT_ICONS, type AgentColor, type AgentIcon, type Position } from './types'

export const FILE_PATH_MESSAGE =
  'Use um caminho relativo com até 3 níveis, sem "..", sem "/" no início, sem arquivo oculto e diferente de SKILL.md.'

export function normalizeName(raw: string): Result<string, DomainError> {
  const name = raw.trim()
  if (name.length === 0) return err(domainError('name-invalid', 'Informe um nome.', 'name'))
  if (name.length > LIMITS.name) {
    return err(
      domainError('name-invalid', `O nome aceita no máximo ${LIMITS.name} caracteres.`, 'name'),
    )
  }
  return ok(name)
}

export function normalizeDescription(raw: string): Result<string, DomainError> {
  const description = raw.replace(/\s*[\r\n]+\s*/g, ' ').trim()
  if (description.length > LIMITS.description) {
    return err(
      domainError(
        'description-too-long',
        `A descrição aceita no máximo ${LIMITS.description} caracteres.`,
        'description',
      ),
    )
  }
  return ok(description)
}

export function validateInstructions(raw: string): Result<string, DomainError> {
  if (raw.length > LIMITS.instructions) {
    return err(
      domainError(
        'instructions-too-long',
        `As instruções aceitam no máximo ${LIMITS.instructions} caracteres.`,
        'instructions',
      ),
    )
  }
  return ok(raw)
}

export function normalizeModel(raw: string): Result<string, DomainError> {
  const model = raw.trim()
  if (model.length > LIMITS.model) {
    return err(
      domainError(
        'model-too-long',
        `O modelo aceita no máximo ${LIMITS.model} caracteres.`,
        'model',
      ),
    )
  }
  return ok(model)
}

export function normalizeTools(raw: readonly string[]): Result<string[], DomainError> {
  const tools: string[] = []
  for (const item of raw) {
    const tool = item.trim()
    if (tool.length === 0 || tool.length > LIMITS.toolName || tool.includes(',')) {
      return err(
        domainError(
          'tool-invalid',
          `Ferramenta inválida: use de 1 a ${LIMITS.toolName} caracteres, sem vírgula.`,
          'tools',
        ),
      )
    }
    if (!tools.includes(tool)) tools.push(tool)
  }
  if (tools.length > LIMITS.toolsPerAgent) {
    return err(
      domainError(
        'tools-too-many',
        `Um agente aceita no máximo ${LIMITS.toolsPerAgent} ferramentas.`,
        'tools',
      ),
    )
  }
  return ok(tools)
}

export function validateSlugFormat(slug: string): Result<string, DomainError> {
  if (slug.length === 0 || slug.length > LIMITS.slug || !SLUG_PATTERN.test(slug)) {
    return err(
      domainError(
        'slug-invalid',
        'Use letras minúsculas, números e hífens, começando por letra (até 64 caracteres).',
        'slug',
      ),
    )
  }
  return ok(slug)
}

export function validateColor(color: string): Result<AgentColor, DomainError> {
  const found = AGENT_COLORS.find((item) => item === color)
  return found === undefined
    ? err(domainError('color-invalid', 'Cor desconhecida.', 'color'))
    : ok(found)
}

export function validateIcon(icon: string): Result<AgentIcon, DomainError> {
  const found = AGENT_ICONS.find((item) => item === icon)
  return found === undefined
    ? err(domainError('icon-invalid', 'Ícone desconhecido.', 'icon'))
    : ok(found)
}

export function validatePosition(position: Position): Result<Position, DomainError> {
  if (!Number.isFinite(position.x) || !Number.isFinite(position.y)) {
    return err(domainError('position-invalid', 'Posição inválida.', 'position'))
  }
  return ok({ x: position.x, y: position.y })
}

export function validateFilePath(path: string): Result<string, DomainError> {
  const valid =
    path.length > 0 &&
    path.length <= LIMITS.filePath &&
    SKILL_FILE_PATH_PATTERN.test(path) &&
    path.toLowerCase() !== 'skill.md'
  return valid ? ok(path) : err(domainError('file-path-invalid', FILE_PATH_MESSAGE, 'path'))
}

export function validateFileContent(content: string): Result<string, DomainError> {
  if (content.length > LIMITS.fileContent) {
    return err(
      domainError(
        'file-content-too-long',
        `O arquivo aceita no máximo ${LIMITS.fileContent} caracteres.`,
        'content',
      ),
    )
  }
  return ok(content)
}
