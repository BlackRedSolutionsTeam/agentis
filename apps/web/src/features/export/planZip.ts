import { type ExportTargetId, type Issue, type Workspace, APP_INFO } from '@agentis/core'
import { buildExportBundle, findBlockingIssues, type ExportBundle } from '@agentis/core/export'

export interface ZipPlan {
  bundle: ExportBundle | null
  blocking: Issue[]
  reason: string | null
}

export function planZip(
  workspace: Workspace,
  targets: readonly ExportTargetId[],
  exportedAt: string,
): ZipPlan {
  const blocking = findBlockingIssues(workspace)
  if (blocking.length > 0) {
    return { bundle: null, blocking, reason: 'Corrija os problemas listados para exportar.' }
  }
  const result = buildExportBundle(workspace, targets, { app: APP_INFO, exportedAt })
  if (!result.ok) return { bundle: null, blocking: [], reason: result.error.message }
  return { bundle: result.value, blocking: [], reason: null }
}
