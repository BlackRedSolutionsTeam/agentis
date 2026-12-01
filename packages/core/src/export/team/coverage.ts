import type { ExportTargetId } from '../../types'

export type CoverageLevel = 'yes' | 'blocks' | 'detects' | 'protocol' | 'unavailable'

export const COVERAGE_LEVEL_LABEL: Record<CoverageLevel, string> = {
  yes: 'Sim',
  blocks: 'Bloqueia',
  detects: 'Detecta depois',
  protocol: 'Só protocolo',
  unavailable: 'Não disponível',
}

export interface CoverageCell {
  level: CoverageLevel
  note: string
}

export interface CoverageRow {
  id: string
  label: string
  cells: Record<ExportTargetId, CoverageCell>
}

export const EXPORT_COVERAGE: readonly CoverageRow[] = [
  {
    id: 'central',
    label: 'Despacho central',
    cells: {
      'claude-code': { level: 'yes', note: 'Sim (não verificado com a CLI real)' },
      codex: { level: 'yes', note: 'Sim (não verificado com a CLI real)' },
      cursor: { level: 'yes', note: 'Sim (não verificado com a CLI real)' },
      'gemini-cli': { level: 'yes', note: 'Sim (não verificado com a CLI real)' },
    },
  },
  {
    id: 'sessions',
    label: 'Sessões novas',
    cells: {
      'claude-code': { level: 'yes', note: 'Sim, verificado' },
      codex: {
        level: 'yes',
        note: 'Sim, verificado; o supervisor do pai abre a sessão fora do sandbox do Codex',
      },
      cursor: { level: 'unavailable', note: 'Não disponível (não verificado)' },
      'gemini-cli': { level: 'unavailable', note: 'Não disponível (não verificado)' },
    },
  },
  {
    id: 'before-edit',
    label: 'Bloqueio antes de editar',
    cells: {
      'claude-code': { level: 'blocks', note: 'Bloqueia (gancho)' },
      codex: {
        level: 'blocks',
        note: 'Bloqueia (não verificado): edições por `apply_patch`, só em projeto confiável e com os ganchos aprovados em `/hooks`; sem isso, só protocolo',
      },
      cursor: { level: 'protocol', note: 'Só protocolo (ganchos experimentais)' },
      'gemini-cli': { level: 'protocol', note: 'Só protocolo (ganchos experimentais)' },
    },
  },
  {
    id: 'preexisting',
    label: 'Impede editar arquivo que já tinha mudança sua',
    cells: {
      'claude-code': { level: 'blocks', note: 'Bloqueia (linha de base automática)' },
      codex: {
        level: 'blocks',
        note: 'Bloqueia (não verificado) em `apply_patch`, nas mesmas condições dos ganchos',
      },
      cursor: { level: 'protocol', note: 'Só protocolo (`baseline`, `check`)' },
      'gemini-cli': { level: 'protocol', note: 'Só protocolo' },
    },
  },
  {
    id: 'shell',
    label: 'Edição por comando de shell',
    cells: {
      'claude-code': { level: 'detects', note: 'Detecta depois (gancho pós-comando)' },
      codex: {
        level: 'detects',
        note: 'Detecta depois (gancho pós-comando e fim do turno)',
      },
      cursor: { level: 'detects', note: 'Detecta depois, se rodar `reconcile`' },
      'gemini-cli': { level: 'detects', note: 'Detecta depois, se rodar `reconcile`' },
    },
  },
  {
    id: 'external-editor',
    label: 'Se você editar durante a sessão',
    cells: {
      'claude-code': { level: 'blocks', note: 'Bloqueia a próxima edição do agente' },
      codex: {
        level: 'blocks',
        note: 'Bloqueia (não verificado) a próxima edição por `apply_patch`',
      },
      cursor: { level: 'protocol', note: 'Só protocolo (`check`)' },
      'gemini-cli': { level: 'protocol', note: 'Só protocolo (`check`)' },
    },
  },
]

export const BEFORE_EDIT_ROW_ID = 'before-edit'

export interface CoverageRowFor {
  id: string
  label: string
  cells: { target: ExportTargetId; cell: CoverageCell }[]
}

export function coverageFor(targets: readonly ExportTargetId[]): CoverageRowFor[] {
  return EXPORT_COVERAGE.map((row) => ({
    id: row.id,
    label: row.label,
    cells: targets.map((target) => ({ target, cell: row.cells[target] })),
  }))
}

export function boardLevelOf(target: ExportTargetId): CoverageLevel {
  const row = EXPORT_COVERAGE.find((item) => item.id === BEFORE_EDIT_ROW_ID)
  return row?.cells[target].level ?? 'protocol'
}

export const SESSIONS_ROW_ID = 'sessions'

export function sessionsAvailableIn(target: ExportTargetId): boolean {
  const row = EXPORT_COVERAGE.find((item) => item.id === SESSIONS_ROW_ID)
  return row !== undefined && row.cells[target].level !== 'unavailable'
}
