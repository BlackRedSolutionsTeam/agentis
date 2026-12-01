import { domainError, type DomainError } from '../errors'
import { normalizeName } from '../fieldRules'
import { err, ok, type Result } from '../result'
import { AGENT_COLORS, type AgentColor } from '../types'

export interface ProjectSlot {
  id: string
  position: number
}

export function validateProjectName(raw: string): Result<string, DomainError> {
  return normalizeName(raw)
}

export function projectNameKey(name: string): string {
  return name.trim().normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('pt-BR')
}

export function nextColor(usedColors: readonly string[]): AgentColor {
  const counts = new Map<string, number>()
  for (const color of usedColors) counts.set(color, (counts.get(color) ?? 0) + 1)
  let best: AgentColor = AGENT_COLORS[0]
  let bestCount = Number.POSITIVE_INFINITY
  for (const color of AGENT_COLORS) {
    const used = counts.get(color) ?? 0
    if (used < bestCount) {
      best = color
      bestCount = used
    }
  }
  return best
}

function between(before: number, after: number): Result<number, DomainError> {
  const middle = before + (after - before) / 2
  if (!(middle > before && middle < after)) {
    return err(domainError('position-exhausted', 'Sem espaço entre os vizinhos.', 'after'))
  }
  return ok(middle)
}

export function positionAfter(
  sorted: readonly ProjectSlot[],
  afterId: string | null,
): Result<number, DomainError> {
  const first = sorted[0]
  const last = sorted.at(-1)
  if (first === undefined || last === undefined) {
    return afterId === null
      ? ok(1)
      : err(domainError('not-found', 'Projeto anterior não encontrado.', 'after'))
  }
  if (afterId === null) return ok(first.position - 1)
  const index = sorted.findIndex((slot) => slot.id === afterId)
  const previous = sorted[index]
  if (previous === undefined) {
    return err(domainError('not-found', 'Projeto anterior não encontrado.', 'after'))
  }
  const next = sorted[index + 1]
  if (next === undefined) return ok(previous.position + 1)
  return between(previous.position, next.position)
}

export function respacePositions(ids: readonly string[]): ProjectSlot[] {
  return ids.map((id, index) => ({ id, position: index + 1 }))
}
