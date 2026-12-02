import type { Agent, Id, Skill, SkillFile, Workspace } from './types'

export interface WorkflowFieldChange {
  field: string
  from: unknown
  to: unknown
}

export interface AgentChange {
  slug: string
  fields: string[]
}

export interface FileChanges {
  added: string[]
  removed: string[]
  changed: string[]
}

export interface SkillChange {
  slug: string
  fields: string[]
  files: FileChanges
}

export interface StepChange {
  delegation: string
  from: number | null
  to: number | null
}

export interface WorkspaceDiff {
  workflow: WorkflowFieldChange[]
  agents: { added: string[]; removed: string[]; changed: AgentChange[] }
  skills: { added: string[]; removed: string[]; changed: SkillChange[] }
  links: { added: string[]; removed: string[] }
  delegations: { added: string[]; removed: string[]; stepChanged: StepChange[] }
}

const WORKFLOW_IGNORED = new Set([
  'agents',
  'skills',
  'links',
  'delegations',
  'viewport',
  'createdAt',
  'updatedAt',
  'id',
])

const ITEM_IGNORED = new Set(['id', 'position', 'createdAt', 'updatedAt'])

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function sameValue(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((item, index) => sameValue(item, b[index]))
  }
  if (isRecord(a) && isRecord(b)) {
    const keys = new Set([...Object.keys(a), ...Object.keys(b)])
    return [...keys].every((key) => sameValue(a[key], b[key]))
  }
  return false
}

function keysOf(a: object, b: object): string[] {
  return [...new Set([...Object.keys(a), ...Object.keys(b)])]
}

function workflowChanges(from: Workspace, to: Workspace): WorkflowFieldChange[] {
  const before = from as unknown as Record<string, unknown>
  const after = to as unknown as Record<string, unknown>
  const changes: WorkflowFieldChange[] = []
  for (const key of keysOf(before, after)) {
    if (WORKFLOW_IGNORED.has(key)) continue
    const a = before[key]
    const b = after[key]
    if (key === 'exportOptions' && isRecord(a) && isRecord(b)) {
      for (const option of keysOf(a, b)) {
        if (!sameValue(a[option], b[option])) {
          changes.push({ field: `exportOptions.${option}`, from: a[option], to: b[option] })
        }
      }
      continue
    }
    if (!sameValue(a, b)) changes.push({ field: key, from: a, to: b })
  }
  return changes
}

function changedFields(a: object, b: object, ignored: ReadonlySet<string>): string[] {
  const before = a as Record<string, unknown>
  const after = b as Record<string, unknown>
  return keysOf(before, after).filter(
    (key) => !ignored.has(key) && !sameValue(before[key], after[key]),
  )
}

function byId<T extends { id: Id }>(items: readonly T[]): Map<Id, T> {
  return new Map(items.map((item) => [item.id, item]))
}

interface Matched<T> {
  added: T[]
  removed: T[]
  kept: [T, T][]
}

function match<T extends { id: Id }>(from: readonly T[], to: readonly T[]): Matched<T> {
  const before = byId(from)
  const after = byId(to)
  return {
    added: to.filter((item) => !before.has(item.id)),
    removed: from.filter((item) => !after.has(item.id)),
    kept: to.flatMap((item) => {
      const old = before.get(item.id)
      return old === undefined ? [] : [[old, item] as [T, T]]
    }),
  }
}

function agentChanges(from: Workspace, to: Workspace): WorkspaceDiff['agents'] {
  const matched = match<Agent>(from.agents, to.agents)
  return {
    added: matched.added.map((agent) => agent.slug),
    removed: matched.removed.map((agent) => agent.slug),
    changed: matched.kept.flatMap(([old, now]) => {
      const fields = changedFields(old, now, ITEM_IGNORED)
      return fields.length === 0 ? [] : [{ slug: now.slug, fields }]
    }),
  }
}

function fileChanges(from: readonly SkillFile[], to: readonly SkillFile[]): FileChanges {
  const before = new Map(from.map((file) => [file.path.toLowerCase(), file]))
  const after = new Map(to.map((file) => [file.path.toLowerCase(), file]))
  return {
    added: to.filter((file) => !before.has(file.path.toLowerCase())).map((file) => file.path),
    removed: from.filter((file) => !after.has(file.path.toLowerCase())).map((file) => file.path),
    changed: to
      .filter((file) => {
        const old = before.get(file.path.toLowerCase())
        return old !== undefined && old.content !== file.content
      })
      .map((file) => file.path),
  }
}

const SKILL_IGNORED = new Set([...ITEM_IGNORED, 'files'])

function skillChanges(from: Workspace, to: Workspace): WorkspaceDiff['skills'] {
  const matched = match<Skill>(from.skills, to.skills)
  return {
    added: matched.added.map((skill) => skill.slug),
    removed: matched.removed.map((skill) => skill.slug),
    changed: matched.kept.flatMap(([old, now]) => {
      const files = fileChanges(old.files, now.files)
      const touched = files.added.length + files.removed.length + files.changed.length > 0
      const fields = [...changedFields(old, now, SKILL_IGNORED), ...(touched ? ['files'] : [])]
      return fields.length === 0 ? [] : [{ slug: now.slug, fields, files }]
    }),
  }
}

function slugMap(items: readonly { id: Id; slug: string }[]): Map<Id, string> {
  return new Map(items.map((item) => [item.id, item.slug]))
}

function pairLabel(left: Map<Id, string>, right: Map<Id, string>, a: Id, b: Id): string {
  return `${left.get(a) ?? a} -> ${right.get(b) ?? b}`
}

function linkChanges(from: Workspace, to: Workspace): WorkspaceDiff['links'] {
  const keyOf = (link: { agentId: Id; skillId: Id }) => `${link.agentId}|${link.skillId}`
  const before = new Set(from.links.map(keyOf))
  const after = new Set(to.links.map(keyOf))
  const oldAgents = slugMap(from.agents)
  const oldSkills = slugMap(from.skills)
  const newAgents = slugMap(to.agents)
  const newSkills = slugMap(to.skills)
  return {
    added: to.links
      .filter((link) => !before.has(keyOf(link)))
      .map((link) => pairLabel(newAgents, newSkills, link.agentId, link.skillId)),
    removed: from.links
      .filter((link) => !after.has(keyOf(link)))
      .map((link) => pairLabel(oldAgents, oldSkills, link.agentId, link.skillId)),
  }
}

function delegationChanges(from: Workspace, to: Workspace): WorkspaceDiff['delegations'] {
  const keyOf = (item: { fromAgentId: Id; toAgentId: Id }) =>
    `${item.fromAgentId}|${item.toAgentId}`
  const before = new Map(from.delegations.map((item) => [keyOf(item), item]))
  const after = new Set(to.delegations.map(keyOf))
  const oldAgents = slugMap(from.agents)
  const newAgents = slugMap(to.agents)
  const stepChanged: StepChange[] = []
  const added: string[] = []
  for (const item of to.delegations) {
    const label = pairLabel(newAgents, newAgents, item.fromAgentId, item.toAgentId)
    const old = before.get(keyOf(item))
    if (old === undefined) {
      added.push(label)
      continue
    }
    const a = old.step ?? null
    const b = item.step ?? null
    if (a !== b) stepChanged.push({ delegation: label, from: a, to: b })
  }
  return {
    added,
    removed: from.delegations
      .filter((item) => !after.has(keyOf(item)))
      .map((item) => pairLabel(oldAgents, oldAgents, item.fromAgentId, item.toAgentId)),
    stepChanged,
  }
}

export function diffWorkspaces(from: Workspace, to: Workspace): WorkspaceDiff {
  return {
    workflow: workflowChanges(from, to),
    agents: agentChanges(from, to),
    skills: skillChanges(from, to),
    links: linkChanges(from, to),
    delegations: delegationChanges(from, to),
  }
}

function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? '' : 's'}`
}

function group(noun: string, counts: [number, string][]): string | null {
  const present = counts.filter(([count]) => count > 0)
  if (present.length === 0) return null
  return present
    .map(([count, verb], index) =>
      index === 0 ? `${plural(count, noun)} ${verb}` : `${count} ${verb}`,
    )
    .join(', ')
}

function renamedCount(changes: readonly { fields: string[] }[]): number {
  return changes.filter((change) => change.fields.includes('slug')).length
}

export function summarizeDiff(diff: WorkspaceDiff): string {
  const agentRenamed = renamedCount(diff.agents.changed)
  const skillRenamed = renamedCount(diff.skills.changed)
  const parts = [
    diff.workflow.length === 0
      ? null
      : `workflow ${diff.workflow.map((change) => change.field).join(', ')} changed`,
    group('agent', [
      [diff.agents.added.length, 'added'],
      [diff.agents.removed.length, 'removed'],
      [agentRenamed, 'renamed'],
      [diff.agents.changed.length - agentRenamed, 'changed'],
    ]),
    group('skill', [
      [diff.skills.added.length, 'added'],
      [diff.skills.removed.length, 'removed'],
      [skillRenamed, 'renamed'],
      [diff.skills.changed.length - skillRenamed, 'changed'],
    ]),
    group('link', [
      [diff.links.added.length, 'added'],
      [diff.links.removed.length, 'removed'],
    ]),
    group('delegation', [
      [diff.delegations.added.length, 'added'],
      [diff.delegations.removed.length, 'removed'],
      [diff.delegations.stepChanged.length, 'with a new step'],
    ]),
  ].filter((part): part is string => part !== null)
  return parts.length === 0 ? 'no changes' : parts.join('; ')
}
