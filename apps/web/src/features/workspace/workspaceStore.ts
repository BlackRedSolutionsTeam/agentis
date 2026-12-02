import { create } from 'zustand'
import {
  type DomainError,
  type Result,
  err,
  ok,
  type Agent,
  type CreatedConnected,
  type Delegation,
  type Id,
  type Link,
  type Skill,
  type SkillFile,
  type Viewport,
  type Workspace,
  addAgent,
  addDelegator,
  addLinkedAgent,
  addLinkedSkill,
  addSkill,
  addSkillFile,
  addSubAgent,
  connect,
  delegate,
  disconnect,
  disconnectPair,
  describeAgentRemoval,
  describeSkillRemoval,
  moveNodes,
  removeAgent,
  removeSkill,
  removeSkillFile,
  setDelegationStep,
  setViewport,
  undelegate,
  undelegatePair,
  updateAgent,
  updateSkill,
  updateSkillFile,
  updateWorkspace,
  type AgentPatch,
  type NewAgentInput,
  type NewSkillFileInput,
  type NewSkillInput,
  type NodeMove,
  type RemovalImpact,
  type SkillFilePatch,
  type SkillPatch,
  type WorkspacePatch,
} from '@agentis/core'
import {
  canRedo,
  canUndo,
  createHistory,
  pushHistory,
  redoHistory,
  replacePresent,
  undoHistory,
  type History,
} from './history'
import { isRemoteWorkspace } from './workflowSync'

export interface Selection {
  nodeIds: Id[]
  linkIds: Id[]
}

export interface EditOptions {
  group?: string
}

export interface WorkspaceState {
  workspace: Workspace | null
  history: History<Workspace> | null
  selection: Selection
  canUndo: boolean
  canRedo: boolean
  revision: number
  readOnly: boolean
  setReadOnly: (readOnly: boolean) => void
  open: (workspace: Workspace) => void
  close: () => void
  select: (selection: Partial<Selection>) => void
  clearSelection: () => void
  updateWorkspace: (patch: WorkspacePatch, options?: EditOptions) => Result<Workspace, DomainError>
  addAgent: (input?: NewAgentInput) => Result<Agent, DomainError>
  updateAgent: (id: Id, patch: AgentPatch, options?: EditOptions) => Result<Agent, DomainError>
  removeAgent: (id: Id) => Result<Workspace, DomainError>
  addSkill: (input?: NewSkillInput) => Result<Skill, DomainError>
  updateSkill: (id: Id, patch: SkillPatch, options?: EditOptions) => Result<Skill, DomainError>
  removeSkill: (id: Id) => Result<Workspace, DomainError>
  addSkillFile: (skillId: Id, input: NewSkillFileInput) => Result<SkillFile, DomainError>
  updateSkillFile: (
    skillId: Id,
    fileId: Id,
    patch: SkillFilePatch,
    options?: EditOptions,
  ) => Result<Workspace, DomainError>
  removeSkillFile: (skillId: Id, fileId: Id) => Result<Workspace, DomainError>
  connect: (agentId: Id, skillId: Id) => Result<Link, DomainError>
  disconnect: (linkId: Id) => Result<Workspace, DomainError>
  disconnectPair: (agentId: Id, skillId: Id) => Result<Workspace, DomainError>
  delegate: (fromAgentId: Id, toAgentId: Id) => Result<Delegation, DomainError>
  undelegate: (delegationId: Id) => Result<Workspace, DomainError>
  undelegatePair: (fromAgentId: Id, toAgentId: Id) => Result<Workspace, DomainError>
  setDelegationStep: (delegationId: Id, step: number | null) => Result<Workspace, DomainError>
  addSubAgent: (fromAgentId: Id, input?: NewAgentInput) => Result<CreatedConnected, DomainError>
  addDelegator: (toAgentId: Id, input?: NewAgentInput) => Result<CreatedConnected, DomainError>
  addLinkedSkill: (agentId: Id, input?: NewSkillInput) => Result<CreatedConnected, DomainError>
  addLinkedAgent: (skillId: Id, input?: NewAgentInput) => Result<CreatedConnected, DomainError>
  commitWorkspace: (next: Workspace) => void
  moveNodes: (moves: readonly NodeMove[]) => void
  setViewport: (viewport: Viewport) => void
  describeRemoval: (kind: 'agent' | 'skill', id: Id) => RemovalImpact | null
  undo: () => void
  redo: () => void
  undoIfRevision: (revision: number) => boolean
}

const EMPTY_SELECTION: Selection = { nodeIds: [], linkIds: [] }

const notOpen: DomainError = { code: 'not-found', message: 'Nenhum workspace aberto.' }

export const READ_ONLY_MESSAGE =
  'Esta é uma cópia da comunidade e só recebe as atualizações do autor. Desvincule para editar.'

const readOnlyError: DomainError = { code: 'not-found', message: READ_ONLY_MESSAGE }

function pruneSelection(selection: Selection, workspace: Workspace): Selection {
  const nodeIds = new Set([
    ...workspace.agents.map((a) => a.id),
    ...workspace.skills.map((s) => s.id),
  ])
  const linkIds = new Set([
    ...workspace.links.map((link) => link.id),
    ...workspace.delegations.map((delegation) => delegation.id),
  ])
  return {
    nodeIds: selection.nodeIds.filter((id) => nodeIds.has(id)),
    linkIds: selection.linkIds.filter((id) => linkIds.has(id)),
  }
}

function contentOf(workspace: Workspace): string {
  return JSON.stringify({ ...workspace, updatedAt: null, viewport: null })
}

function groupKey(kind: string, id: Id, patch: object): string {
  return `${kind}:${id}:${Object.keys(patch).sort().join(',')}`
}

export const useWorkspaceStore = create<WorkspaceState>((set, get) => {
  function historyState(
    history: History<Workspace>,
  ): Pick<WorkspaceState, 'history' | 'workspace' | 'canUndo' | 'canRedo'> {
    const locked = get().readOnly
    return {
      history,
      workspace: history.present,
      canUndo: !locked && canUndo(history),
      canRedo: !locked && canRedo(history),
    }
  }

  function commit(next: Workspace, group?: string): void {
    const { history, selection, revision, readOnly } = get()
    if (history === null) return
    if (readOnly && !isRemoteWorkspace(next)) return
    if (contentOf(history.present) === contentOf(next)) return
    const options = group === undefined ? { at: Date.now() } : { at: Date.now(), group }
    const updated = pushHistory(history, next, options)
    set({
      ...historyState(updated),
      selection: pruneSelection(selection, next),
      revision: revision + 1,
    })
  }

  function mutate<T>(
    run: (workspace: Workspace) => Result<T, DomainError>,
    next: (value: T) => Workspace,
    group?: string,
  ): Result<T, DomainError> {
    const { workspace, readOnly } = get()
    if (workspace === null) return err(notOpen)
    if (readOnly) return err(readOnlyError)
    const result = run(workspace)
    if (!result.ok) return result
    commit(next(result.value), group)
    return result
  }

  function createdTogether(
    run: (workspace: Workspace) => Result<CreatedConnected, DomainError>,
  ): Result<CreatedConnected, DomainError> {
    const { workspace, readOnly } = get()
    if (workspace === null) return err(notOpen)
    if (readOnly) return err(readOnlyError)
    const result = run(workspace)
    if (!result.ok) return result
    commit(result.value.workspace)
    return result
  }

  return {
    workspace: null,
    history: null,
    selection: EMPTY_SELECTION,
    canUndo: false,
    canRedo: false,
    revision: 0,
    readOnly: false,

    setReadOnly: (readOnly) => {
      const { history } = get()
      set({
        readOnly,
        canUndo: !readOnly && history !== null && canUndo(history),
        canRedo: !readOnly && history !== null && canRedo(history),
      })
    },
    open: (workspace) => {
      set({
        ...historyState(createHistory(workspace)),
        selection: EMPTY_SELECTION,
        revision: get().revision + 1,
      })
    },
    close: () => {
      set({
        workspace: null,
        history: null,
        selection: EMPTY_SELECTION,
        canUndo: false,
        canRedo: false,
        readOnly: false,
        revision: get().revision + 1,
      })
    },
    select: (selection) => {
      set({
        selection: {
          nodeIds: selection.nodeIds ?? [],
          linkIds: selection.linkIds ?? [],
        },
      })
    },
    clearSelection: () => {
      set({ selection: EMPTY_SELECTION })
    },

    updateWorkspace: (patch, options) =>
      mutate(
        (ws) => updateWorkspace(ws, patch),
        (ws) => ws,
        options?.group ?? groupKey('workspace', 'self', patch),
      ),

    addAgent: (input) => {
      const { workspace, readOnly } = get()
      if (workspace === null) return err(notOpen)
      if (readOnly) return err(readOnlyError)
      const result = addAgent(workspace, input)
      if (!result.ok) return result
      commit(result.value.workspace)
      return ok(result.value.item)
    },
    updateAgent: (id, patch, options) => {
      const result = mutate(
        (ws) => updateAgent(ws, id, patch),
        (ws) => ws,
        options?.group ?? groupKey('agent', id, patch),
      )
      if (!result.ok) return result
      const updated = get().workspace?.agents.find((agent) => agent.id === id)
      return updated === undefined
        ? err({ code: 'not-found', message: 'Agente não encontrado.' })
        : ok(updated)
    },
    removeAgent: (id) =>
      mutate(
        (ws) => removeAgent(ws, id),
        (ws) => ws,
      ),

    addSkill: (input) => {
      const { workspace, readOnly } = get()
      if (workspace === null) return err(notOpen)
      if (readOnly) return err(readOnlyError)
      const result = addSkill(workspace, input)
      if (!result.ok) return result
      commit(result.value.workspace)
      return ok(result.value.item)
    },
    updateSkill: (id, patch, options) => {
      const result = mutate(
        (ws) => updateSkill(ws, id, patch),
        (ws) => ws,
        options?.group ?? groupKey('skill', id, patch),
      )
      if (!result.ok) return result
      const updated = get().workspace?.skills.find((skill) => skill.id === id)
      return updated === undefined
        ? err({ code: 'not-found', message: 'Skill não encontrada.' })
        : ok(updated)
    },
    removeSkill: (id) =>
      mutate(
        (ws) => removeSkill(ws, id),
        (ws) => ws,
      ),

    addSkillFile: (skillId, input) => {
      const { workspace, readOnly } = get()
      if (workspace === null) return err(notOpen)
      if (readOnly) return err(readOnlyError)
      const result = addSkillFile(workspace, skillId, input)
      if (!result.ok) return result
      commit(result.value.workspace)
      return ok(result.value.item)
    },
    updateSkillFile: (skillId, fileId, patch, options) =>
      mutate(
        (ws) => updateSkillFile(ws, skillId, fileId, patch),
        (ws) => ws,
        options?.group ?? groupKey('file', fileId, patch),
      ),
    removeSkillFile: (skillId, fileId) =>
      mutate(
        (ws) => removeSkillFile(ws, skillId, fileId),
        (ws) => ws,
      ),

    connect: (agentId, skillId) => {
      const { workspace, readOnly } = get()
      if (workspace === null) return err(notOpen)
      if (readOnly) return err(readOnlyError)
      const result = connect(workspace, agentId, skillId)
      if (!result.ok) return result
      commit(result.value.workspace)
      return ok(result.value.item)
    },
    disconnect: (linkId) =>
      mutate(
        (ws) => disconnect(ws, linkId),
        (ws) => ws,
      ),
    disconnectPair: (agentId, skillId) =>
      mutate(
        (ws) => disconnectPair(ws, agentId, skillId),
        (ws) => ws,
      ),

    delegate: (fromAgentId, toAgentId) => {
      const { workspace, readOnly } = get()
      if (workspace === null) return err(notOpen)
      if (readOnly) return err(readOnlyError)
      const result = delegate(workspace, fromAgentId, toAgentId)
      if (!result.ok) return result
      commit(result.value.workspace)
      return ok(result.value.item)
    },
    undelegate: (delegationId) =>
      mutate(
        (ws) => undelegate(ws, delegationId),
        (ws) => ws,
      ),
    setDelegationStep: (delegationId, step) =>
      mutate(
        (ws) => setDelegationStep(ws, delegationId, step),
        (ws) => ws,
      ),
    undelegatePair: (fromAgentId, toAgentId) =>
      mutate(
        (ws) => undelegatePair(ws, fromAgentId, toAgentId),
        (ws) => ws,
      ),
    addSubAgent: (fromAgentId, input) =>
      createdTogether((ws) => addSubAgent(ws, fromAgentId, input)),
    addDelegator: (toAgentId, input) => createdTogether((ws) => addDelegator(ws, toAgentId, input)),
    addLinkedSkill: (agentId, input) => createdTogether((ws) => addLinkedSkill(ws, agentId, input)),
    addLinkedAgent: (skillId, input) => createdTogether((ws) => addLinkedAgent(ws, skillId, input)),

    commitWorkspace: (next) => {
      const { workspace } = get()
      if (workspace === null || next.id !== workspace.id) return
      commit(next)
    },
    moveNodes: (moves) => {
      const { workspace, readOnly } = get()
      if (workspace === null || readOnly) return
      const moved = moveNodes(workspace, moves)
      if (moved !== workspace) commit(moved)
    },
    setViewport: (viewport: Viewport) => {
      const { history } = get()
      if (history === null) return
      const next = setViewport(history.present, viewport)
      if (next !== history.present) set(historyState(replacePresent(history, next)))
    },

    describeRemoval: (kind, id) => {
      const { workspace } = get()
      if (workspace === null) return null
      return kind === 'agent'
        ? describeAgentRemoval(workspace, id)
        : describeSkillRemoval(workspace, id)
    },

    undo: () => {
      const { history, selection, revision, readOnly } = get()
      if (history === null || readOnly || !canUndo(history)) return
      const stepped = undoHistory(history)
      const restored = { ...stepped.present, viewport: history.present.viewport }
      const next = replacePresent(stepped, restored)
      set({
        ...historyState(next),
        selection: pruneSelection(selection, restored),
        revision: revision + 1,
      })
    },
    redo: () => {
      const { history, selection, revision, readOnly } = get()
      if (history === null || readOnly || !canRedo(history)) return
      const stepped = redoHistory(history)
      const restored = { ...stepped.present, viewport: history.present.viewport }
      const next = replacePresent(stepped, restored)
      set({
        ...historyState(next),
        selection: pruneSelection(selection, restored),
        revision: revision + 1,
      })
    },
    undoIfRevision: (revision) => {
      if (get().revision !== revision) return false
      get().undo()
      return true
    },
  }
})
