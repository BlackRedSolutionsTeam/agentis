import {
  AGENTIS_CONFIG_VERSION,
  LIMITS,
  RUNTIME_VERSION,
  type AgentisConfig,
  type AgentisConfigAgent,
  type RuntimeTool,
} from '@agentis/runtime'
import { EXPORT_TARGET_IDS, type ExportTargetId } from '../../types'
import type { ExportPlan } from '../types'

export const RUNTIME_TOOL_OF: Record<ExportTargetId, RuntimeTool> = {
  'claude-code': 'claude',
  codex: 'codex',
  cursor: 'cursor',
  'gemini-cli': 'gemini',
}

export function runtimeToolsOf(targets: readonly ExportTargetId[]): RuntimeTool[] {
  return EXPORT_TARGET_IDS.filter((id) => targets.includes(id)).map((id) => RUNTIME_TOOL_OF[id])
}

export interface AgentisConfigInput {
  plan: ExportPlan
  targets: readonly ExportTargetId[]
  workspaceSlug: string
  generatedBy: string
}

export function buildAgentisConfig(input: AgentisConfigInput): AgentisConfig {
  const { plan } = input
  const { options } = plan
  const destinos = runtimeToolsOf(input.targets)
  const agentes: Record<string, AgentisConfigAgent> = {}
  for (const agent of plan.agents) {
    agentes[agent.slug] = { nome: agent.name, delega: [...agent.delegates], edita: agent.edits }
  }
  return {
    versao: AGENTIS_CONFIG_VERSION,
    runtime: RUNTIME_VERSION,
    workspace: input.workspaceSlug,
    geradoPor: input.generatedBy,
    modo: options.delegationMode === 'sessions' ? 'sessoes' : 'despacho-central',
    quadro: options.board,
    destinos,
    ferramentaPadrao: destinos[0] ?? 'claude',
    raizes: [...plan.roots],
    agentes,
    limites: {
      profundidade: options.maxDepth,
      repeticoesNaPilha: LIMITS.stackRepetitions,
      despachosPorArvore: LIMITS.dispatchesPerTree.default,
      sessoesVivas: LIMITS.liveSessions.default,
      tempoPorDelegacaoMin: options.sessionTimeoutMinutes,
      esperaMaxSegundos: LIMITS.waitSeconds.max,
      respostaMaxCaracteres: LIMITS.responseMaxChars,
      reservaMin: LIMITS.claimMinutes.default,
    },
    sessoes: {
      comandosPermitidos: [...options.allowedCommands],
      codexRedeNoSandbox: options.codexSandboxNetwork,
      experimentais: false,
      claude: { orcamentoUsd: null },
      codex: { modelo: null, esforco: null },
    },
  }
}

export function serializeAgentisConfig(config: AgentisConfig): string {
  return `${JSON.stringify(config, null, 2)}\n`
}
