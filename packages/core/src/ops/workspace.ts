import { domainError, type DomainError } from '../errors'
import { normalizeName } from '../fieldRules'
import {
  DEFAULT_EXPORT_OPTIONS,
  mergeExportOptions,
  type ExportOptionsPatch,
} from '../exportOptions'
import { LIMITS } from '../limits'
import { err, ok, type Result } from '../result'
import type { Id, Position, Viewport, WorkflowInput, Workspace } from '../types'
import { normalizeWorkflowInputs } from '../workflowInputs'
import { systemContext, type OpContext } from './context'

export interface WorkspacePatch {
  name?: string
  description?: string
}

export interface NodeMove {
  id: Id
  position: Position
}

export const EMPTY_VIEWPORT: Viewport = { x: 0, y: 0, zoom: 1 }

export function createWorkspace(
  name: string,
  ctx: OpContext = systemContext,
): Result<Workspace, DomainError> {
  const normalized = normalizeName(name)
  if (!normalized.ok) return normalized
  const now = ctx.now()
  return ok({
    id: ctx.newId(),
    name: normalized.value,
    description: '',
    agents: [],
    skills: [],
    links: [],
    delegations: [],
    exportOptions: { ...DEFAULT_EXPORT_OPTIONS, allowedCommands: [] },
    inputs: [],
    viewport: EMPTY_VIEWPORT,
    createdAt: now,
    updatedAt: now,
  })
}

export function updateWorkspace(
  ws: Workspace,
  patch: WorkspacePatch,
  ctx: OpContext = systemContext,
): Result<Workspace, DomainError> {
  const next = { ...ws }
  if (patch.name !== undefined) {
    const name = normalizeName(patch.name)
    if (!name.ok) return name
    next.name = name.value
  }
  if (patch.description !== undefined) {
    const description = patch.description.replace(/\s*[\r\n]+\s*/g, ' ').trim()
    if (description.length > LIMITS.workspaceDescription) {
      return err(
        domainError(
          'description-too-long',
          `A descrição aceita no máximo ${LIMITS.workspaceDescription} caracteres.`,
          'description',
        ),
      )
    }
    next.description = description
  }
  return ok({ ...next, updatedAt: ctx.now() })
}

export function setExportOptions(
  ws: Workspace,
  patch: ExportOptionsPatch,
  ctx: OpContext = systemContext,
): Result<Workspace, DomainError> {
  const merged = mergeExportOptions(ws.exportOptions, patch)
  if (!merged.ok) return merged
  return ok({ ...ws, exportOptions: merged.value, updatedAt: ctx.now() })
}

export function setWorkflowInputs(
  ws: Workspace,
  inputs: readonly WorkflowInput[],
  ctx: OpContext = systemContext,
): Result<Workspace, DomainError> {
  const normalized = normalizeWorkflowInputs(inputs)
  if (!normalized.ok) return normalized
  return ok({ ...ws, inputs: normalized.value, updatedAt: ctx.now() })
}

export function moveNodes(
  ws: Workspace,
  moves: readonly NodeMove[],
  ctx: OpContext = systemContext,
): Workspace {
  const target = new Map(moves.map((move) => [move.id, move.position]))
  const valid = (position: Position | undefined): position is Position =>
    position !== undefined && Number.isFinite(position.x) && Number.isFinite(position.y)
  const touched = [...target].some(
    ([id, position]) =>
      valid(position) &&
      (ws.agents.some((agent) => agent.id === id) || ws.skills.some((skill) => skill.id === id)),
  )
  if (!touched) return ws
  const placed = <T extends { id: Id; position: Position }>(item: T): T => {
    const position = target.get(item.id)
    return valid(position) ? { ...item, position: { x: position.x, y: position.y } } : item
  }
  return {
    ...ws,
    agents: ws.agents.map(placed),
    skills: ws.skills.map(placed),
    updatedAt: ctx.now(),
  }
}

export function setViewport(ws: Workspace, viewport: Viewport): Workspace {
  const finite = Number.isFinite(viewport.x) && Number.isFinite(viewport.y)
  if (!finite || !(viewport.zoom > 0) || !Number.isFinite(viewport.zoom)) return ws
  const same =
    ws.viewport.x === viewport.x &&
    ws.viewport.y === viewport.y &&
    ws.viewport.zoom === viewport.zoom
  return same ? ws : { ...ws, viewport: { x: viewport.x, y: viewport.y, zoom: viewport.zoom } }
}

export function duplicateWorkspace(
  ws: Workspace,
  name: string,
  ctx: OpContext = systemContext,
): Result<Workspace, DomainError> {
  const normalized = normalizeName(name)
  if (!normalized.ok) return normalized
  const now = ctx.now()
  const agentIds = new Map(ws.agents.map((agent) => [agent.id, ctx.newId()]))
  const skillIds = new Map(ws.skills.map((skill) => [skill.id, ctx.newId()]))
  const links = ws.links.flatMap((link) => {
    const agentId = agentIds.get(link.agentId)
    const skillId = skillIds.get(link.skillId)
    return agentId === undefined || skillId === undefined
      ? []
      : [{ id: ctx.newId(), agentId, skillId, createdAt: link.createdAt }]
  })
  const delegations = ws.delegations.flatMap((delegation) => {
    const fromAgentId = agentIds.get(delegation.fromAgentId)
    const toAgentId = agentIds.get(delegation.toAgentId)
    return fromAgentId === undefined || toAgentId === undefined
      ? []
      : [{ id: ctx.newId(), fromAgentId, toAgentId, createdAt: delegation.createdAt }]
  })
  return ok({
    ...ws,
    id: ctx.newId(),
    name: normalized.value,
    agents: ws.agents.map((agent) => ({
      ...agent,
      id: agentIds.get(agent.id) ?? ctx.newId(),
      tools: [...agent.tools],
    })),
    skills: ws.skills.map((skill) => ({
      ...skill,
      id: skillIds.get(skill.id) ?? ctx.newId(),
      files: skill.files.map((file) => ({ ...file, id: ctx.newId() })),
    })),
    links,
    delegations,
    inputs: ws.inputs.map((input) => ({ ...input })),
    exportOptions: { ...ws.exportOptions, allowedCommands: [...ws.exportOptions.allowedCommands] },
    createdAt: now,
    updatedAt: now,
  })
}

export function importedName(name: string, existingNames: Iterable<string>): string {
  const taken = new Set(existingNames)
  for (let attempt = 1; ; attempt += 1) {
    const tail = attempt === 1 ? ' (importado)' : ` (importado ${attempt})`
    const candidate = `${name.slice(0, LIMITS.name - tail.length).trimEnd()}${tail}`
    if (!taken.has(candidate)) return candidate
  }
}

export function asImportedWorkspace(
  ws: Workspace,
  existingNames: Iterable<string>,
  ctx: OpContext = systemContext,
): Workspace {
  const taken = new Set(existingNames)
  const name = taken.has(ws.name) ? importedName(ws.name, taken) : ws.name
  return { ...ws, id: ctx.newId(), name, updatedAt: ctx.now() }
}
