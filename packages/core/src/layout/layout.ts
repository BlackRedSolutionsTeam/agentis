import { analyzeDelegations, delegationStepOf } from '../delegation'
import type { Id, Position, Workspace } from '../types'
import type { NodeMove } from '../workspaceOps'
import { NODE_SIZE } from './placement'

const GRID = 12
const AGENT_GAP = 72
const SKILL_GAP = 40
const COLUMN_GAP = 232

interface Slot {
  id: Id
  kind: 'agent' | 'skill'
  column: number
  origin: Position
  links: readonly Id[]
  step: number
}

function snap(value: number): number {
  return Math.round(value / GRID) * GRID
}

function slotHeight(slot: Slot): number {
  return NODE_SIZE[slot.kind].height
}

function slotGap(slot: Slot): number {
  return slot.kind === 'agent' ? AGENT_GAP : SKILL_GAP
}

function columnHeight(slots: readonly Slot[]): number {
  if (slots.length === 0) return 0
  return slots.reduce((sum, slot, index) => {
    const gap = index === slots.length - 1 ? 0 : slotGap(slot)
    return sum + slotHeight(slot) + gap
  }, 0)
}

function byOrigin(a: Slot, b: Slot): number {
  return a.origin.y - b.origin.y || a.origin.x - b.origin.x
}

function buildSlots(ws: Workspace): Slot[] {
  const analysis = analyzeDelegations(ws)
  const columnOfAgent = new Map<Id, number>(
    ws.agents.map((agent) => [agent.id, (analysis.level.get(agent.id) ?? 1) - 1]),
  )
  const usersOf = new Map<Id, Id[]>()
  for (const link of ws.links) {
    if (!columnOfAgent.has(link.agentId)) continue
    usersOf.set(link.skillId, [...(usersOf.get(link.skillId) ?? []), link.agentId])
  }
  const agentSlots = ws.agents.map((agent): Slot => ({
    id: agent.id,
    kind: 'agent',
    column: columnOfAgent.get(agent.id) ?? 0,
    origin: agent.position,
    links: analysis.callers.get(agent.id) ?? [],
    step: Math.min(
      ...(analysis.callers.get(agent.id) ?? []).map(
        (caller) => delegationStepOf(analysis, caller, agent.id) ?? Number.POSITIVE_INFINITY,
      ),
      Number.POSITIVE_INFINITY,
    ),
  }))
  const lastAgentColumn = Math.max(0, ...agentSlots.map((slot) => slot.column))
  const skillSlots = ws.skills.map((skill): Slot => {
    const users = usersOf.get(skill.id) ?? []
    const deepest = Math.max(...users.map((id) => columnOfAgent.get(id) ?? 0))
    return {
      id: skill.id,
      kind: 'skill',
      column: users.length === 0 ? lastAgentColumn + 1 : deepest + 1,
      origin: skill.position,
      links: users,
      step: Number.POSITIVE_INFINITY,
    }
  })
  return [...agentSlots, ...skillSlots]
}

export function organizeLayout(ws: Workspace): NodeMove[] {
  const slots = buildSlots(ws)
  if (slots.length === 0) return []
  const lastColumn = Math.max(...slots.map((slot) => slot.column))
  const columns: Slot[][] = Array.from({ length: lastColumn + 1 }, () => [])
  slots.forEach((slot) => columns[slot.column]?.push(slot))
  const tallest = Math.max(...columns.map(columnHeight))
  const centerY = new Map<Id, number>()
  const moves: NodeMove[] = []

  columns.forEach((column, columnIndex) => {
    const barycenter = (slot: Slot): number => {
      const known = slot.links
        .map((id) => centerY.get(id))
        .filter((value): value is number => value !== undefined)
      return known.length === 0
        ? Number.POSITIVE_INFINITY
        : known.reduce((sum, value) => sum + value, 0) / known.length
    }
    const ordered = [...column].sort((a, b) => {
      const left = barycenter(a)
      const right = barycenter(b)
      if (left !== right) return left < right ? -1 : 1
      if (a.kind !== b.kind) return a.kind === 'agent' ? -1 : 1
      if (a.step !== b.step) return a.step < b.step ? -1 : 1
      return byOrigin(a, b)
    })
    let cursor = (tallest - columnHeight(ordered)) / 2
    const x = snap(columnIndex * (NODE_SIZE.agent.width + COLUMN_GAP))
    for (const slot of ordered) {
      const y = snap(cursor)
      moves.push({ id: slot.id, position: { x, y } })
      centerY.set(slot.id, y + slotHeight(slot) / 2)
      cursor += slotHeight(slot) + slotGap(slot)
    }
  })
  return moves
}
