import { EXPORT_TARGET_IDS, type ExportTargetId, type Workspace } from '../../types'
import { prepareExport } from '../emit/prepare'
import type { ExportTarget, TargetOutput } from '../types'
import { claudeCodeTarget } from './claudeCode'
import { codexTarget } from './codex'
import { cursorTarget } from './cursor'
import { geminiCliTarget } from './geminiCli'

const BY_ID: Record<ExportTargetId, ExportTarget> = {
  'claude-code': claudeCodeTarget,
  codex: codexTarget,
  cursor: cursorTarget,
  'gemini-cli': geminiCliTarget,
}

export const EXPORT_TARGETS: readonly ExportTarget[] = EXPORT_TARGET_IDS.map((id) => BY_ID[id])

export function findExportTarget(id: ExportTargetId): ExportTarget {
  return BY_ID[id]
}

export function generateTarget(id: ExportTargetId, workspace: Workspace): TargetOutput {
  const plan = prepareExport(workspace)
  const output = BY_ID[id].generate(plan)
  return { files: output.files, warnings: [...plan.warnings, ...output.warnings] }
}
