import { EXPORT_TARGET_LABEL } from '../../delegation'
import { sessionsAvailableIn } from '../team/coverage'
import type { ExportPlan, ExportTarget, ExportWarning } from '../types'

function sessionsWarnings(plan: ExportPlan, targets: readonly ExportTarget[]): ExportWarning[] {
  if (!plan.hasDelegation || plan.options.delegationMode !== 'sessions') return []
  return targets
    .filter((target) => !sessionsAvailableIn(target.id))
    .map((target) => ({
      code: 'sessions-tool',
      target: target.id,
      message: `${EXPORT_TARGET_LABEL[target.id]}: as sessões novas não funcionam nesta ferramenta. Troque para o modo central ou abra a raiz no Claude Code ou no Codex.`,
    }))
}

function boardWarnings(plan: ExportPlan, targets: readonly ExportTarget[]): ExportWarning[] {
  if (!plan.options.board) return []
  return targets
    .filter((target) => target.id === 'cursor' || target.id === 'gemini-cli')
    .map((target) => ({
      code: 'board-protocol-only',
      target: target.id,
      message: `${EXPORT_TARGET_LABEL[target.id]}: o quadro de coordenação funciona só por protocolo, sem bloqueio automático antes de editar. Os agentes precisam seguir os passos.`,
    }))
}

export function delegationWarnings(
  plan: ExportPlan,
  targets: readonly ExportTarget[],
): ExportWarning[] {
  return [...sessionsWarnings(plan, targets), ...boardWarnings(plan, targets)]
}
