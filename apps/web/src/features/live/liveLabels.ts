import type { LiveAgent, LiveAgentStatus, LiveRunStatus } from '@/shared/api/contract'

export const AGENT_STATUS_LABEL: Record<LiveAgentStatus, string> = {
  idle: 'Em espera',
  working: 'Trabalhando',
  waiting: 'Aguardando',
  done: 'Concluído',
  failed: 'Falhou',
}

export const RUN_STATUS_LABEL: Record<LiveRunStatus, string> = {
  running: 'Em andamento',
  done: 'Concluída',
  failed: 'Falhou',
  cancelled: 'Cancelada',
}

export const STATUS_HEX: Record<LiveAgentStatus | LiveRunStatus, string> = {
  idle: '#8593b2',
  working: '#22d3ee',
  running: '#22d3ee',
  waiting: '#fbbf24',
  done: '#34d399',
  failed: '#fb7185',
  cancelled: '#8593b2',
}

export function displayName(agent: Pick<LiveAgent, 'name' | 'instanceOf'>): string {
  if (agent.instanceOf === null) return agent.name
  const trimmed = agent.name.replace(/\s*#\d+$/, '')
  return trimmed.length > 0 ? trimmed : agent.name
}
