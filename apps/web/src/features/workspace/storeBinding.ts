import type { Workspace } from '@agentis/core'
import { isRemoteWorkspace } from './workflowSync'
import { useWorkspaceStore } from './workspaceStore'

export function onlyViewportChanged(previous: Workspace, next: Workspace): boolean {
  const before: Record<string, unknown> = { ...previous }
  const after: Record<string, unknown> = { ...next }
  const keys = new Set([...Object.keys(before), ...Object.keys(after)])
  return [...keys].every((key) => key === 'viewport' || before[key] === after[key])
}

export function bindStoreToAutosave(
  workflowId: string,
  schedule: (workspace: Workspace) => void,
): () => void {
  return useWorkspaceStore.subscribe((state, previous) => {
    const { workspace } = state
    if (workspace === null || workspace === previous.workspace) return
    if (previous.workspace?.id !== workspace.id || workspace.id !== workflowId) return
    if (isRemoteWorkspace(workspace)) return
    if (onlyViewportChanged(previous.workspace, workspace)) return
    schedule(workspace)
  })
}
