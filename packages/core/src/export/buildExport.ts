import { serializeAgentFile, type AppInfo } from '../agent-file/serializeAgentFile'
import { err, ok, type Result } from '../result'
import { slugify } from '../slug'
import { EXPORT_TARGET_IDS, type ExportTargetId, type Issue, type Workspace } from '../types'
import { validateWorkspace } from '../validateWorkspace'
import { delegationWarnings } from './emit/delegationWarnings'
import { mergeFiles } from './emit/mergeFiles'
import { isClaudeModelAlias } from './emit/model'
import { prepareExport, reservedFree } from './emit/prepare'
import { README_PATH, renderReadme } from './emit/readme'
import { includesRuntime, runtimeBundle } from './team/runtimeBundle'
import { EXPORT_TARGETS } from './targets'
import type {
  ExportBundle,
  ExportError,
  ExportFile,
  ExportPlan,
  ExportTarget,
  ExportWarning,
} from './types'

export interface ExportContext {
  app: AppInfo
  exportedAt: string
}

function selectedTargets(ids: readonly ExportTargetId[]): ExportTarget[] {
  return EXPORT_TARGETS.filter((target) => ids.includes(target.id))
}

export function findBlockingIssues(workspace: Workspace): Issue[] {
  return validateWorkspace(workspace).filter(
    (issue) => issue.severity === 'error' && issue.code !== 'slug-duplicated',
  )
}

function issueWarnings(workspace: Workspace): ExportWarning[] {
  return validateWorkspace(workspace)
    .filter((issue) => issue.severity === 'warning')
    .map((issue) => ({
      code: issue.code === 'delegation-cut' ? 'delegation-cut' : 'workspace-issue',
      message: issue.message,
    }))
}

function joinLabels(targets: readonly ExportTarget[]): string {
  const labels = targets.map((target) => target.label)
  const last = labels.at(-1)
  if (last === undefined || labels.length === 1) return last ?? ''
  return `${labels.slice(0, -1).join(', ')} e ${last}`
}

function sharingWarnings(plan: ExportPlan, targets: readonly ExportTarget[]): ExportWarning[] {
  const warnings: ExportWarning[] = []
  const others = targets.filter((target) => target.id !== 'claude-code')
  const otherLabels = joinLabels(others)
  const allLabels = joinLabels(targets)
  for (const agent of plan.agents) {
    const hasModel = agent.model.length > 0 && agent.model !== 'inherit'
    if (hasModel && others.length > 0 && isClaudeModelAlias(agent.model)) {
      warnings.push({
        code: 'model-shared',
        message: `O modelo "${agent.model}" do agente "${agent.name}" é do Claude e vai como está para ${otherLabels}; essas ferramentas podem não reconhecê-lo. Deixe o campo vazio para usar o modelo padrão delas.`,
      })
    } else if (hasModel && targets.length > 1) {
      warnings.push({
        code: 'model-shared',
        message: `O modelo "${agent.model}" do agente "${agent.name}" vai para ${allLabels}; nomes de modelo são próprios de cada ferramenta.`,
      })
    }
    if (agent.tools.length > 0 && others.length > 0) {
      warnings.push({
        code: 'tools-claude-only',
        message: `As ferramentas permitidas do agente "${agent.name}" só são exportadas para o Claude Code.`,
      })
    }
  }
  return warnings
}

function uniqueWarnings(warnings: readonly ExportWarning[]): ExportWarning[] {
  const seen = new Set<string>()
  return warnings.filter((warning) => {
    const key = `${warning.code}|${warning.target ?? ''}|${warning.path ?? ''}|${warning.message}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

export function agentFilePathOf(workspace: Workspace): string {
  return `.agentis/${reservedFree(slugify(workspace.name, 'workspace'))}.agent`
}

export function buildExportBundle(
  workspace: Workspace,
  targetIds: readonly ExportTargetId[],
  context: ExportContext,
): Result<ExportBundle, ExportError> {
  const targets = selectedTargets(targetIds)
  if (targets.length === 0) {
    return err({ code: 'no-targets', message: 'Escolha pelo menos um destino.' })
  }
  const issues = findBlockingIssues(workspace)
  if (issues.length > 0) {
    return err({
      code: 'blocked',
      message: `Corrija ${issues.length} problema(s) antes de exportar.`,
      issues,
    })
  }

  const plan = prepareExport(workspace)
  const outputs = targets.map((target) => target.generate(plan))
  const warnings = uniqueWarnings([
    ...plan.warnings,
    ...issueWarnings(workspace),
    ...sharingWarnings(plan, targets),
    ...delegationWarnings(plan, targets),
    ...outputs.flatMap((output) => output.warnings),
  ])
  const agentFilePath = agentFilePathOf(workspace)
  const extras: ExportFile[] = [
    {
      path: README_PATH,
      content: renderReadme({
        workspaceName: plan.workspaceName,
        appName: context.app.name,
        appVersion: context.app.version,
        exportedAt: context.exportedAt,
        targets,
        agentFilePath,
        warnings,
        hasDelegation: plan.hasDelegation,
        options: plan.options,
        roots: plan.roots,
        hasRuntime: includesRuntime(plan),
      }),
    },
    {
      path: agentFilePath,
      content: serializeAgentFile(workspace, { app: context.app, savedAt: context.exportedAt }),
    },
  ]

  const runtime = runtimeBundle({
    plan,
    targets: targets.map((target) => target.id),
    workspaceSlug: reservedFree(slugify(workspace.name, 'workspace')),
    generatedBy: `${context.app.name} ${context.app.version}`,
  })
  const merged = mergeFiles([...outputs.flatMap((output) => output.files), ...extras, ...runtime])
  if (!merged.ok) return merged
  return ok({
    files: merged.value,
    warnings,
    targets: EXPORT_TARGET_IDS.filter((id) => targets.some((target) => target.id === id)),
    agentFilePath,
  })
}
