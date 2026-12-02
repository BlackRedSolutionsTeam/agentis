import type { DomainError, DomainErrorCode } from '../errors'
import {
  MAX_OPS_PER_BATCH,
  type AgentEditInput,
  type Op,
  type SkillEditInput,
  type SkillFileInput,
} from './opSchema'
import { replaceOnce } from './textEdits'
import {
  addAgent,
  addSkill,
  addSkillFile,
  connect,
  delegate,
  disconnectPair,
  findDelegation,
  removeAgent,
  removeSkill,
  removeSkillFile,
  setDelegationStep,
  setExportOptions,
  setWorkflowInputs,
  undelegatePair,
  updateAgent,
  updateSkill,
  updateSkillFile,
  updateWorkspace,
  type AgentPatch,
  type SkillPatch,
} from '../workspaceOps'
import { err, ok, type Result } from '../result'
import type { Id, Skill, Workspace } from '../types'
import { placeNodes } from './placeNodes'
import { resolveItem, type CreatedRef, type RefKind, type RefResolution } from './resolveRef'

export interface ApplyOpsOptions {
  autoLayout?: boolean
}

export interface CreatedItem {
  kind: RefKind
  id: Id
  slug: string
  name: string
  ref?: string
}

export interface ApplyOpsSuccess {
  workspace: Workspace
  created: CreatedItem[]
  notes: string[]
  applied: number
  laidOut: number
}

export interface ApplyOpsFailure {
  index: number
  op: string
  code: string
  message: string
  field?: string
  candidates?: string[]
}

interface Failure {
  code: string
  message: string
  field?: string
  candidates?: string[]
}

interface State {
  ws: Workspace
  created: Map<string, CreatedRef>
  items: CreatedItem[]
  notes: string[]
  autoPlace: Set<Id>
}

const HINTS: Partial<Record<DomainErrorCode, string>> = {
  'slug-duplicated': 'That slug is already used by another item of the same kind.',
  'slug-invalid':
    'Slugs use lowercase letters, digits and hyphens, start with a letter, up to 64 characters.',
  'name-invalid': 'Names need 1 to 80 characters.',
  'limit-agents': 'The workflow is at the limit of 200 agents.',
  'limit-skills': 'The workflow is at the limit of 500 skills.',
  'limit-links': 'The workflow is at the limit of 2000 skill links.',
  'limit-delegations': 'The workflow is at the limit of 1000 delegations.',
  'delegation-self': 'An agent cannot delegate to itself.',
  'delegation-step-invalid': 'The stage is an integer from 1 to 20.',
  'file-path-invalid':
    'Use a relative path with up to 3 levels, without "..", a leading "/", hidden files or SKILL.md.',
  'file-path-duplicated': 'This skill already has a file at that path.',
  'files-too-many': 'A skill accepts at most 20 supporting files.',
  'color-invalid': 'Unknown color.',
  'icon-invalid': 'Unknown icon.',
}

function failFromDomain(error: DomainError): Failure {
  const hint = HINTS[error.code]
  return {
    code: error.code,
    message: hint === undefined ? error.message : `${hint} (${error.message})`,
    ...(error.field === undefined ? {} : { field: error.field }),
  }
}

function hasValues(patch: object): boolean {
  return Object.values(patch).some((value) => value !== undefined)
}

function refProblem(resolution: Extract<RefResolution, { ok: false }>): Failure {
  return {
    code: resolution.code,
    message: resolution.message,
    candidates: resolution.candidates,
  }
}

function agentRef(state: State, ref: string) {
  return resolveItem('agent', ref, state.ws.agents, state.created)
}

function skillRef(state: State, ref: string) {
  return resolveItem('skill', ref, state.ws.skills, state.created)
}

function remember(state: State, item: CreatedItem, ref: string | undefined): void {
  if (ref !== undefined) state.created.set(ref, { kind: item.kind, id: item.id })
  state.items.push(ref === undefined ? item : { ...item, ref: `$${ref}` })
}

function checkRef(state: State, ref: string | undefined): Failure | null {
  if (ref === undefined) return null
  if (!state.created.has(ref)) return null
  return {
    code: 'ref-duplicated',
    message: `The batch label "${ref}" is already used by an earlier op. Use a different "ref".`,
  }
}

function createAgent(state: State, op: Extract<Op, { op: 'create_agent' }>): Failure | null {
  const refFailure = checkRef(state, op.ref)
  if (refFailure !== null) return refFailure
  const input: AgentPatch = { ...op, slug: undefined }
  const added = addAgent(state.ws, input)
  if (!added.ok) return failFromDomain(added.error)
  let next = added.value.workspace
  const agent = added.value.item
  if (op.slug !== undefined) {
    const renamed = updateAgent(next, agent.id, { slug: op.slug })
    if (!renamed.ok) return failFromDomain(renamed.error)
    next = renamed.value
  }
  state.ws = next
  const stored = next.agents.find((item) => item.id === agent.id) ?? agent
  if (op.position === undefined) state.autoPlace.add(agent.id)
  remember(state, { kind: 'agent', id: stored.id, slug: stored.slug, name: stored.name }, op.ref)
  return null
}

function editFailure(index: number, message: string, code: string): Failure {
  return { code, message: `edits[${index}]: ${message}`, field: `edits.${index}` }
}

function applyAgentEdits(
  ws: Workspace,
  agentId: Id,
  edits: readonly AgentEditInput[],
): Result<Workspace, Failure> {
  let next = ws
  for (const [index, edit] of edits.entries()) {
    const agent = next.agents.find((item) => item.id === agentId)
    if (agent === undefined) return err(editFailure(index, 'Agent not found.', 'not-found'))
    const field = edit.field ?? 'instructions'
    const replaced = replaceOnce(agent[field], edit, `the agent ${field}`)
    if (!replaced.ok) return err(editFailure(index, replaced.error.message, replaced.error.code))
    const updated = updateAgent(next, agentId, { [field]: replaced.value })
    if (!updated.ok) {
      const failure = failFromDomain(updated.error)
      return err(editFailure(index, failure.message, failure.code))
    }
    next = updated.value
  }
  return ok(next)
}

function updateAgentOp(state: State, op: Extract<Op, { op: 'update_agent' }>): Failure | null {
  const resolved = agentRef(state, op.agent)
  if (!resolved.ok) return refProblem(resolved)
  const patch: AgentPatch = op.set ?? {}
  const edits = op.edits ?? []
  if (!hasValues(patch) && edits.length === 0) {
    return { code: 'empty-update', message: 'Nothing to change: pass "set" or "edits".' }
  }
  let next = state.ws
  if (hasValues(patch)) {
    const updated = updateAgent(next, resolved.item.id, patch)
    if (!updated.ok) return failFromDomain(updated.error)
    next = updated.value
  }
  const edited = applyAgentEdits(next, resolved.item.id, edits)
  if (!edited.ok) return edited.error
  state.ws = edited.value
  if (patch.position !== undefined) state.autoPlace.delete(resolved.item.id)
  return null
}

function deleteAgentOp(state: State, op: Extract<Op, { op: 'delete_agent' }>): Failure | null {
  const resolved = agentRef(state, op.agent)
  if (!resolved.ok) return refProblem(resolved)
  const removed = removeAgent(state.ws, resolved.item.id)
  if (!removed.ok) return failFromDomain(removed.error)
  state.ws = removed.value
  state.autoPlace.delete(resolved.item.id)
  return null
}

function upsertFile(
  ws: Workspace,
  skillId: Id,
  file: SkillFileInput,
): Result<Workspace, DomainError> {
  const skill = ws.skills.find((item) => item.id === skillId)
  const existing = skill?.files.find((item) => item.path.toLowerCase() === file.path.toLowerCase())
  if (existing !== undefined) {
    return updateSkillFile(ws, skillId, existing.id, { content: file.content })
  }
  const added = addSkillFile(ws, skillId, { path: file.path, content: file.content })
  return added.ok ? ok(added.value.workspace) : added
}

function applyFiles(
  ws: Workspace,
  skillId: Id,
  files: readonly SkillFileInput[],
): Result<Workspace, DomainError> {
  let next = ws
  for (const file of files) {
    const result = upsertFile(next, skillId, file)
    if (!result.ok) return result
    next = result.value
  }
  return ok(next)
}

function createSkill(state: State, op: Extract<Op, { op: 'create_skill' }>): Failure | null {
  const refFailure = checkRef(state, op.ref)
  if (refFailure !== null) return refFailure
  const input: SkillPatch = { ...op, slug: undefined }
  const added = addSkill(state.ws, input)
  if (!added.ok) return failFromDomain(added.error)
  let next = added.value.workspace
  const skill = added.value.item
  if (op.slug !== undefined) {
    const renamed = updateSkill(next, skill.id, { slug: op.slug })
    if (!renamed.ok) return failFromDomain(renamed.error)
    next = renamed.value
  }
  const withFiles = applyFiles(next, skill.id, op.files ?? [])
  if (!withFiles.ok) return failFromDomain(withFiles.error)
  state.ws = withFiles.value
  const stored: Skill = state.ws.skills.find((item) => item.id === skill.id) ?? skill
  if (op.position === undefined) state.autoPlace.add(skill.id)
  remember(state, { kind: 'skill', id: stored.id, slug: stored.slug, name: stored.name }, op.ref)
  return null
}

function removeFilesByPath(
  ws: Workspace,
  skillId: Id,
  paths: readonly string[],
): Result<Workspace, Failure> {
  let next = ws
  for (const path of paths) {
    const skill = next.skills.find((item) => item.id === skillId)
    const file = skill?.files.find((item) => item.path.toLowerCase() === path.toLowerCase())
    if (file === undefined) {
      return err({
        code: 'file-not-found',
        message: `The skill has no supporting file at "${path}".`,
        candidates: (skill?.files ?? []).map((item) => item.path),
      })
    }
    const removed = removeSkillFile(next, skillId, file.id)
    if (!removed.ok) return err(failFromDomain(removed.error))
    next = removed.value
  }
  return ok(next)
}

function editSkillTarget(
  ws: Workspace,
  skillId: Id,
  edit: SkillEditInput,
  index: number,
): Result<Workspace, Failure> {
  const skill = ws.skills.find((item) => item.id === skillId)
  if (skill === undefined) return err(editFailure(index, 'Skill not found.', 'not-found'))
  if (edit.path !== undefined) {
    const wanted = edit.path.toLowerCase()
    const file = skill.files.find((item) => item.path.toLowerCase() === wanted)
    if (file === undefined) {
      return err({
        ...editFailure(
          index,
          `The skill has no supporting file at "${edit.path}".`,
          'file-not-found',
        ),
        candidates: skill.files.map((item) => item.path),
      })
    }
    const replaced = replaceOnce(file.content, edit, `"${file.path}"`)
    if (!replaced.ok) return err(editFailure(index, replaced.error.message, replaced.error.code))
    const updated = updateSkillFile(ws, skillId, file.id, { content: replaced.value })
    if (!updated.ok) {
      const failure = failFromDomain(updated.error)
      return err(editFailure(index, failure.message, failure.code))
    }
    return ok(updated.value)
  }
  const field = edit.field ?? 'instructions'
  const replaced = replaceOnce(skill[field], edit, `the skill ${field}`)
  if (!replaced.ok) return err(editFailure(index, replaced.error.message, replaced.error.code))
  const updated = updateSkill(ws, skillId, { [field]: replaced.value })
  if (!updated.ok) {
    const failure = failFromDomain(updated.error)
    return err(editFailure(index, failure.message, failure.code))
  }
  return ok(updated.value)
}

function applySkillEdits(
  ws: Workspace,
  skillId: Id,
  edits: readonly SkillEditInput[],
): Result<Workspace, Failure> {
  let next = ws
  for (const [index, edit] of edits.entries()) {
    const edited = editSkillTarget(next, skillId, edit, index)
    if (!edited.ok) return edited
    next = edited.value
  }
  return ok(next)
}

function updateSkillOp(state: State, op: Extract<Op, { op: 'update_skill' }>): Failure | null {
  const resolved = skillRef(state, op.skill)
  if (!resolved.ok) return refProblem(resolved)
  const patch: SkillPatch = op.set ?? {}
  const edits = op.edits ?? []
  const hasFileChanges = (op.upsertFiles?.length ?? 0) + (op.removeFiles?.length ?? 0) > 0
  if (!hasValues(patch) && !hasFileChanges && edits.length === 0) {
    return {
      code: 'empty-update',
      message: 'Nothing to change: pass "set", "upsertFiles", "removeFiles" or "edits".',
    }
  }
  const skillId = resolved.item.id
  const afterRemoval = removeFilesByPath(state.ws, skillId, op.removeFiles ?? [])
  if (!afterRemoval.ok) return afterRemoval.error
  let next = afterRemoval.value
  if (hasValues(patch)) {
    const updated = updateSkill(next, skillId, patch)
    if (!updated.ok) return failFromDomain(updated.error)
    next = updated.value
  }
  const withFiles = applyFiles(next, skillId, op.upsertFiles ?? [])
  if (!withFiles.ok) return failFromDomain(withFiles.error)
  const edited = applySkillEdits(withFiles.value, skillId, edits)
  if (!edited.ok) return edited.error
  state.ws = edited.value
  if (patch.position !== undefined) state.autoPlace.delete(skillId)
  return null
}

function deleteSkillOp(state: State, op: Extract<Op, { op: 'delete_skill' }>): Failure | null {
  const resolved = skillRef(state, op.skill)
  if (!resolved.ok) return refProblem(resolved)
  const removed = removeSkill(state.ws, resolved.item.id)
  if (!removed.ok) return failFromDomain(removed.error)
  state.ws = removed.value
  state.autoPlace.delete(resolved.item.id)
  return null
}

function linkSkillOp(state: State, op: Extract<Op, { op: 'link_skill' }>): Failure | null {
  const agent = agentRef(state, op.agent)
  if (!agent.ok) return refProblem(agent)
  const skill = skillRef(state, op.skill)
  if (!skill.ok) return refProblem(skill)
  const linked = connect(state.ws, agent.item.id, skill.item.id)
  if (linked.ok) {
    state.ws = linked.value.workspace
    return null
  }
  if (linked.error.code !== 'link-duplicated') return failFromDomain(linked.error)
  state.notes.push(
    `"${agent.item.slug}" was already linked to "${skill.item.slug}"; nothing changed.`,
  )
  return null
}

function unlinkSkillOp(state: State, op: Extract<Op, { op: 'unlink_skill' }>): Failure | null {
  const agent = agentRef(state, op.agent)
  if (!agent.ok) return refProblem(agent)
  const skill = skillRef(state, op.skill)
  if (!skill.ok) return refProblem(skill)
  const unlinked = disconnectPair(state.ws, agent.item.id, skill.item.id)
  if (unlinked.ok) {
    state.ws = unlinked.value
    return null
  }
  state.notes.push(`"${agent.item.slug}" was not linked to "${skill.item.slug}"; nothing changed.`)
  return null
}

function delegateOp(state: State, op: Extract<Op, { op: 'delegate' }>): Failure | null {
  const from = agentRef(state, op.from)
  if (!from.ok) return refProblem(from)
  const to = agentRef(state, op.to)
  if (!to.ok) return refProblem(to)
  const added = delegate(state.ws, from.item.id, to.item.id)
  if (!added.ok && added.error.code !== 'delegation-duplicated') return failFromDomain(added.error)
  if (added.ok) state.ws = added.value.workspace
  const delegation = findDelegation(state.ws, from.item.id, to.item.id)
  if (op.step !== undefined && delegation !== undefined) {
    const staged = setDelegationStep(state.ws, delegation.id, op.step)
    if (!staged.ok) return failFromDomain(staged.error)
    state.ws = staged.value
    return null
  }
  if (!added.ok) {
    state.notes.push(`"${from.item.slug}" already delegates to "${to.item.slug}"; nothing changed.`)
  }
  return null
}

function undelegateOp(state: State, op: Extract<Op, { op: 'undelegate' }>): Failure | null {
  const from = agentRef(state, op.from)
  if (!from.ok) return refProblem(from)
  const to = agentRef(state, op.to)
  if (!to.ok) return refProblem(to)
  const removed = undelegatePair(state.ws, from.item.id, to.item.id)
  if (removed.ok) {
    state.ws = removed.value
    return null
  }
  state.notes.push(`"${from.item.slug}" did not delegate to "${to.item.slug}"; nothing changed.`)
  return null
}

function updateWorkflowOp(
  state: State,
  op: Extract<Op, { op: 'update_workflow' }>,
): Failure | null {
  if (!hasValues(op.set)) {
    return { code: 'empty-update', message: 'The "set" object has no fields to change.' }
  }
  const { exportOptions, inputs, ...fields } = op.set
  let next = state.ws
  if (hasValues(fields)) {
    const updated = updateWorkspace(next, fields)
    if (!updated.ok) return failFromDomain(updated.error)
    next = updated.value
  }
  if (exportOptions !== undefined) {
    const options = setExportOptions(next, exportOptions)
    if (!options.ok) return failFromDomain(options.error)
    next = options.value
  }
  if (inputs !== undefined) {
    const updated = setWorkflowInputs(next, inputs)
    if (!updated.ok) return failFromDomain(updated.error)
    next = updated.value
  }
  state.ws = next
  return null
}

function runOp(state: State, op: Op): Failure | null {
  switch (op.op) {
    case 'create_agent':
      return createAgent(state, op)
    case 'update_agent':
      return updateAgentOp(state, op)
    case 'delete_agent':
      return deleteAgentOp(state, op)
    case 'create_skill':
      return createSkill(state, op)
    case 'update_skill':
      return updateSkillOp(state, op)
    case 'delete_skill':
      return deleteSkillOp(state, op)
    case 'link_skill':
      return linkSkillOp(state, op)
    case 'unlink_skill':
      return unlinkSkillOp(state, op)
    case 'delegate':
      return delegateOp(state, op)
    case 'undelegate':
      return undelegateOp(state, op)
    case 'update_workflow':
      return updateWorkflowOp(state, op)
  }
}

export function applyOps(
  ws: Workspace,
  ops: readonly Op[],
  options: ApplyOpsOptions = {},
): Result<ApplyOpsSuccess, ApplyOpsFailure> {
  if (ops.length === 0) {
    return err({ index: 0, op: 'none', code: 'empty-batch', message: 'Send at least one op.' })
  }
  if (ops.length > MAX_OPS_PER_BATCH) {
    return err({
      index: MAX_OPS_PER_BATCH,
      op: ops[MAX_OPS_PER_BATCH]?.op ?? 'none',
      code: 'too-many-ops',
      message: `A batch accepts at most ${MAX_OPS_PER_BATCH} ops. Split it in several calls.`,
    })
  }
  const state: State = {
    ws,
    created: new Map(),
    items: [],
    notes: [],
    autoPlace: new Set(),
  }
  for (const [index, op] of ops.entries()) {
    const failure = runOp(state, op)
    if (failure !== null) return err({ index, op: op.op, ...failure })
  }
  const layout =
    options.autoLayout === false
      ? { workspace: state.ws, moved: 0 }
      : placeNodes(
          state.ws,
          new Set(
            [...state.autoPlace].filter(
              (id) =>
                state.ws.agents.some((agent) => agent.id === id) ||
                state.ws.skills.some((skill) => skill.id === id),
            ),
          ),
        )
  return ok({
    workspace: layout.workspace,
    created: state.items,
    notes: state.notes,
    applied: ops.length,
    laidOut: layout.moved,
  })
}
