import type { AgentRole, Delegation, ExportTargetId, Id, Workspace } from './types'

export const AGENT_ROLE_LABEL: Record<AgentRole, string> = {
  orchestrator: 'Orquestrador',
  subagent: 'Sub-agente',
  agent: 'Agente',
}

export const EXPORT_TARGET_LABEL: Record<ExportTargetId, string> = {
  'claude-code': 'Claude Code',
  codex: 'Codex',
  cursor: 'Cursor',
  'gemini-cli': 'Gemini CLI',
}

export interface DelegationAnalysis {
  roles: ReadonlyMap<Id, AgentRole>
  delegates: ReadonlyMap<Id, readonly Id[]>
  callers: ReadonlyMap<Id, readonly Id[]>
  cycles: readonly (readonly Id[])[]
  inCycle: ReadonlySet<Id>
  height: ReadonlyMap<Id, number>
  level: ReadonlyMap<Id, number>
  roots: readonly Id[]
  componentOf: ReadonlyMap<Id, number>
  components: readonly (readonly Id[])[]
  componentChildren: readonly (readonly number[])[]
  steps: ReadonlyMap<Id, ReadonlyMap<Id, number>>
}

function appendTo(map: Map<Id, Id[]>, key: Id, value: Id): void {
  const list = map.get(key)
  if (list === undefined) map.set(key, [value])
  else list.push(value)
}

interface Adjacency {
  delegates: Map<Id, Id[]>
  callers: Map<Id, Id[]>
  steps: Map<Id, Map<Id, number>>
}

function byStep(a: Delegation, b: Delegation): number {
  return (a.step ?? Number.POSITIVE_INFINITY) - (b.step ?? Number.POSITIVE_INFINITY) || 0
}

function buildAdjacency(ws: Workspace): Adjacency {
  const known = new Set(ws.agents.map((agent) => agent.id))
  const delegates = new Map<Id, Id[]>()
  const callers = new Map<Id, Id[]>()
  const steps = new Map<Id, Map<Id, number>>()
  const seen = new Set<string>()
  for (const delegation of [...ws.delegations].sort(byStep)) {
    const { fromAgentId: from, toAgentId: to } = delegation
    if (from === to || !known.has(from) || !known.has(to)) continue
    const key = `${from}\u0000${to}`
    if (seen.has(key)) continue
    seen.add(key)
    appendTo(delegates, from, to)
    appendTo(callers, to, from)
    if (delegation.step !== undefined) {
      const own = steps.get(from) ?? new Map<Id, number>()
      own.set(to, delegation.step)
      steps.set(from, own)
    }
  }
  return { delegates, callers, steps }
}

interface Components {
  componentOf: Map<Id, number>
  components: Id[][]
}

function findComponents(ws: Workspace, delegates: ReadonlyMap<Id, readonly Id[]>): Components {
  const order = new Map(ws.agents.map((agent, index) => [agent.id, index]))
  const index = new Map<Id, number>()
  const lowLink = new Map<Id, number>()
  const onStack = new Set<Id>()
  const stack: Id[] = []
  const componentOf = new Map<Id, number>()
  const components: Id[][] = []
  let counter = 0

  for (const root of ws.agents) {
    if (index.has(root.id)) continue
    const work: { id: Id; next: number }[] = [{ id: root.id, next: 0 }]
    index.set(root.id, counter)
    lowLink.set(root.id, counter)
    counter += 1
    stack.push(root.id)
    onStack.add(root.id)
    while (work.length > 0) {
      const frame = work[work.length - 1]
      if (frame === undefined) break
      const targets = delegates.get(frame.id) ?? []
      const target = targets[frame.next]
      if (target !== undefined) {
        frame.next += 1
        if (!index.has(target)) {
          index.set(target, counter)
          lowLink.set(target, counter)
          counter += 1
          stack.push(target)
          onStack.add(target)
          work.push({ id: target, next: 0 })
        } else if (onStack.has(target)) {
          lowLink.set(frame.id, Math.min(lowLink.get(frame.id) ?? 0, index.get(target) ?? 0))
        }
        continue
      }
      work.pop()
      const parent = work[work.length - 1]
      if (parent !== undefined) {
        lowLink.set(parent.id, Math.min(lowLink.get(parent.id) ?? 0, lowLink.get(frame.id) ?? 0))
      }
      if (lowLink.get(frame.id) === index.get(frame.id)) {
        const members: Id[] = []
        for (;;) {
          const member = stack.pop()
          if (member === undefined) break
          onStack.delete(member)
          members.push(member)
          if (member === frame.id) break
        }
        members.sort((a, b) => (order.get(a) ?? 0) - (order.get(b) ?? 0))
        const id = components.length
        members.forEach((member) => componentOf.set(member, id))
        components.push(members)
      }
    }
  }
  return { componentOf, components }
}

function childComponents(
  components: readonly (readonly Id[])[],
  componentOf: ReadonlyMap<Id, number>,
  delegates: ReadonlyMap<Id, readonly Id[]>,
  order: ReadonlyMap<Id, number>,
): number[][] {
  return components.map((members, id) => {
    const children = new Set<number>()
    for (const member of members) {
      for (const target of delegates.get(member) ?? []) {
        const child = componentOf.get(target)
        if (child !== undefined && child !== id) children.add(child)
      }
    }
    const firstIndex = (component: number): number =>
      order.get(components[component]?.[0] ?? '') ?? 0
    return [...children].sort((a, b) => firstIndex(a) - firstIndex(b))
  })
}

function computeHeights(
  components: readonly (readonly Id[])[],
  children: readonly (readonly number[])[],
): number[] {
  const heights: number[] = []
  components.forEach((members, id) => {
    const below = (children[id] ?? []).reduce(
      (best, child) => Math.max(best, heights[child] ?? 0),
      0,
    )
    heights[id] = members.length + below
  })
  return heights
}

function computeLevels(
  components: readonly (readonly Id[])[],
  children: readonly (readonly number[])[],
): number[] {
  const levels: number[] = components.map(() => 1)
  for (let id = components.length - 1; id >= 0; id -= 1) {
    const size = components[id]?.length ?? 0
    for (const child of children[id] ?? []) {
      levels[child] = Math.max(levels[child] ?? 1, (levels[id] ?? 1) + size)
    }
  }
  return levels
}

export function analyzeDelegations(ws: Workspace): DelegationAnalysis {
  const { delegates, callers, steps } = buildAdjacency(ws)
  const order = new Map(ws.agents.map((agent, index) => [agent.id, index]))
  const { componentOf, components } = findComponents(ws, delegates)
  const children = childComponents(components, componentOf, delegates, order)
  const heights = computeHeights(components, children)
  const levels = computeLevels(components, children)

  const roles = new Map<Id, AgentRole>()
  const height = new Map<Id, number>()
  const level = new Map<Id, number>()
  for (const agent of ws.agents) {
    const called = callers.has(agent.id)
    const calls = delegates.has(agent.id)
    roles.set(agent.id, called ? 'subagent' : calls ? 'orchestrator' : 'agent')
    const component = componentOf.get(agent.id) ?? 0
    height.set(agent.id, heights[component] ?? 1)
    level.set(agent.id, levels[component] ?? 1)
  }

  const hasExternalCaller = (component: number): boolean =>
    (components[component] ?? []).some((member) =>
      (callers.get(member) ?? []).some((caller) => componentOf.get(caller) !== component),
    )
  const cycles = components
    .filter((members) => members.length > 1)
    .sort((a, b) => (order.get(a[0] ?? '') ?? 0) - (order.get(b[0] ?? '') ?? 0))
  const inCycle = new Set(cycles.flat())
  const roots = ws.agents
    .filter((agent) => {
      const component = componentOf.get(agent.id) ?? 0
      const members = components[component] ?? []
      if (members[0] !== agent.id) return false
      if (hasExternalCaller(component)) return false
      return members.length > 1 || delegates.has(agent.id)
    })
    .map((agent) => agent.id)

  return {
    roles,
    delegates,
    callers,
    cycles,
    inCycle,
    height,
    level,
    roots,
    componentOf,
    components,
    componentChildren: children,
    steps,
  }
}

export function delegationStepOf(
  analysis: DelegationAnalysis,
  fromAgentId: Id,
  toAgentId: Id,
): number | undefined {
  return analysis.steps.get(fromAgentId)?.get(toAgentId)
}

export function agentRole(ws: Workspace, id: Id): AgentRole {
  return analyzeDelegations(ws).roles.get(id) ?? 'agent'
}

export function longestChain(analysis: DelegationAnalysis, fromId: Id): Id[] {
  const heights = analysis.height
  const chain: Id[] = []
  let component = analysis.componentOf.get(fromId)
  while (component !== undefined) {
    chain.push(...(analysis.components[component] ?? []))
    let best: number | undefined
    for (const child of analysis.componentChildren[component] ?? []) {
      const childHeight = heights.get(analysis.components[child]?.[0] ?? '') ?? 0
      const bestHeight =
        best === undefined ? -1 : (heights.get(analysis.components[best]?.[0] ?? '') ?? 0)
      if (childHeight > bestHeight) best = child
    }
    component = best
  }
  return chain
}

export function descendantsOf(analysis: DelegationAnalysis, id: Id): Id[] {
  const visited = new Set<Id>([id])
  const result: Id[] = []
  const queue: Id[] = [id]
  for (let head = 0; head < queue.length; head += 1) {
    const current = queue[head]
    if (current === undefined) break
    for (const target of analysis.delegates.get(current) ?? []) {
      if (visited.has(target)) continue
      visited.add(target)
      result.push(target)
      queue.push(target)
    }
  }
  return result
}

export function rootsOf(analysis: DelegationAnalysis): Id[] {
  return [...analysis.roots]
}

export function reachableFrom(analysis: DelegationAnalysis, id: Id): Id[] {
  const visited = new Set<Id>()
  const result: Id[] = []
  const queue: Id[] = [id]
  for (let head = 0; head < queue.length; head += 1) {
    const current = queue[head]
    if (current === undefined) break
    for (const target of analysis.delegates.get(current) ?? []) {
      if (visited.has(target)) continue
      visited.add(target)
      result.push(target)
      queue.push(target)
    }
  }
  return result
}
