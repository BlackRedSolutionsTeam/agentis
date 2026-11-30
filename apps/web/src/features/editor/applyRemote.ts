import type { Workspace } from '@agentis/core'
import { useCanvasUi } from '@/features/canvas'
import { markRemoteWorkspace, useWorkspaceStore } from '@/features/workspace'
import { DURATION, useEffectsStore } from '@/shared/motion'
import { diffWorkspaces, type WorkspaceDiff } from './remoteSync'

const LEAVE_MS = DURATION.base * 1000
const REDUCED_LEAVE_MS = 80

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
}

export type ApplyOutcome =
  { status: 'applied'; diff: WorkspaceDiff } | { status: 'skipped' } | { status: 'stale' }

const SKIPPED: ApplyOutcome = { status: 'skipped' }
const STALE: ApplyOutcome = { status: 'stale' }

export async function applyRemoteWorkspace(
  remote: Workspace,
  baseRevision: number,
): Promise<ApplyOutcome> {
  const store = useWorkspaceStore.getState()
  const current = store.workspace
  if (current === null || current.id !== remote.id) return SKIPPED
  if (store.revision !== baseRevision) return STALE
  const diff = diffWorkspaces(current, remote)
  const ui = useCanvasUi.getState()
  const animate = document.visibilityState === 'visible'

  if (animate && (diff.removedNodeIds.length > 0 || diff.removedLinkIds.length > 0)) {
    ui.markLeaving(diff.removedNodeIds, diff.removedLinkIds)
    const reduced = useEffectsStore.getState().preference === 'reduced'
    await sleep(reduced ? REDUCED_LEAVE_MS : LEAVE_MS)
  }

  const after = useWorkspaceStore.getState()
  const latest = after.workspace
  if (latest === null || latest.id !== remote.id) {
    ui.clearLeaving()
    return SKIPPED
  }
  if (after.revision !== baseRevision) {
    ui.clearLeaving()
    return STALE
  }
  const next = markRemoteWorkspace({ ...remote, viewport: latest.viewport })
  useWorkspaceStore.getState().commitWorkspace(next)
  ui.clearLeaving()
  if (animate) ui.markFresh(diff.addedNodeIds, diff.addedLinkIds)
  return { status: 'applied', diff }
}
