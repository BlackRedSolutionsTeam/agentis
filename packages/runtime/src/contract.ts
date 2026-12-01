export const RUNTIME_VERSION = '1.0.0'
export const AGENTIS_CONFIG_VERSION = 1
export const MCP_SERVER_NAME = 'agentis-bus'
export const RUNTIME_COMMAND = 'node .agentis/bin/agentis.mjs'
export const TASKS_DIR = '.agentis/tarefas'
export const CONFIG_PATH = '.agentis/agentis.json'
export const PERSONAS_DIR = '.agentis/agentes'
export const DELEGATION_FENCE = 'agentis-delegar'
export const DISPATCH_HEADER = 'AGENTIS-DESPACHO v1'
export const DISPATCH_HEADER_END = 'FIM-DESPACHO'

export const RUNTIME_TOOLS = ['claude', 'codex', 'cursor', 'gemini'] as const
export type RuntimeTool = (typeof RUNTIME_TOOLS)[number]
export const SESSION_TOOLS: readonly RuntimeTool[] = ['claude', 'codex']

export const BOARD_TOOL_NAMES = [
  'bus_status',
  'bus_read',
  'bus_post',
  'bus_claim',
  'bus_release',
  'bus_check',
] as const
export const DISPATCH_TOOL_NAMES = ['bus_dispatch', 'bus_delegate'] as const
export const SESSION_TOOL_NAMES = [
  'delegar_iniciar',
  'delegar_esperar',
  'delegar_resultado',
  'delegar_cancelar',
] as const

export const LIMITS = {
  maxDepth: { min: 2, max: 10, default: 5 },
  stackRepetitions: 2,
  dispatchesPerTree: { min: 1, max: 40, default: 20 },
  liveSessions: { min: 1, max: 16, default: 8 },
  sessionTimeoutMinutes: { min: 1, max: 60, default: 15 },
  waitSeconds: { default: 50, max: 110 },
  responseMaxChars: 60000,
  claimMinutes: { min: 1, max: 60, default: 10 },
  taskMaxBytes: 204800,
  requestTaskMaxChars: 20000,
  requestsPerAnswer: 4,
  allowedCommands: { max: 20, maxLength: 100 },
} as const

export const EXIT = {
  ok: 0,
  failed: 1,
  usage: 2,
  outsideMap: 3,
  limit: 4,
  timeout: 5,
  toolUnavailable: 6,
  board: 7,
  cancelled: 8,
  reserved: 10,
  changed: 11,
  preexisting: 12,
  running: 20,
} as const

export interface RuntimeFileOptions {
  board: boolean
  sessions: boolean
  tools: readonly RuntimeTool[]
}

export interface RuntimeFile {
  path: string
  content: string
}

export type AgentisMode = 'despacho-central' | 'sessoes'

export interface AgentisConfigAgent {
  nome: string
  delega: string[]
  edita: boolean
  ferramenta?: RuntimeTool
}

export interface AgentisConfig {
  versao: 1
  runtime: string
  workspace: string
  geradoPor: string
  modo: AgentisMode
  quadro: boolean
  destinos: RuntimeTool[]
  ferramentaPadrao: RuntimeTool
  raizes: string[]
  agentes: Record<string, AgentisConfigAgent>
  limites: {
    profundidade: number
    repeticoesNaPilha: 2
    despachosPorArvore: number
    sessoesVivas: number
    tempoPorDelegacaoMin: number
    esperaMaxSegundos: number
    respostaMaxCaracteres: number
    reservaMin: number
  }
  sessoes: {
    comandosPermitidos: string[]
    codexRedeNoSandbox: boolean
    experimentais: boolean
    claude: { orcamentoUsd: number | null }
    codex: { modelo: string | null; esforco: 'low' | 'medium' | 'high' | null }
  }
}
