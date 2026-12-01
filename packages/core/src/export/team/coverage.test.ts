import { describe, expect, it } from 'vitest'
import { EXPORT_TARGET_IDS } from '../../types'
import { buildExportBundle } from '../buildExport'
import { buildExampleTeam, EXPORT_CONTEXT, unwrap } from '../exportFixtures'
import { boardLevelOf, coverageFor, EXPORT_COVERAGE, sessionsAvailableIn } from './coverage'

describe('coverage', () => {
  it('tem as seis linhas da RN-42', () => {
    expect(EXPORT_COVERAGE.map((row) => row.label)).toEqual([
      'Despacho central',
      'Sessões novas',
      'Bloqueio antes de editar',
      'Impede editar arquivo que já tinha mudança sua',
      'Edição por comando de shell',
      'Se você editar durante a sessão',
    ])
  })

  it('os selos de cada destino batem com a tabela', () => {
    expect(boardLevelOf('claude-code')).toBe('blocks')
    expect(boardLevelOf('codex')).toBe('blocks')
    expect(boardLevelOf('cursor')).toBe('protocol')
    expect(boardLevelOf('gemini-cli')).toBe('protocol')
    const sessions = EXPORT_COVERAGE[1]
    expect(sessions?.cells.cursor.level).toBe('unavailable')
    expect(sessions?.cells['gemini-cli'].level).toBe('unavailable')
    expect(EXPORT_COVERAGE[4]?.cells['claude-code'].level).toBe('detects')
  })

  it('marca como não verificado o que depende da CLI real', () => {
    const central = EXPORT_COVERAGE.find((row) => row.id === 'central')
    expect(central?.cells['claude-code'].note).toBe('Sim (não verificado com a CLI real)')
    for (const id of ['before-edit', 'preexisting', 'external-editor']) {
      const row = EXPORT_COVERAGE.find((item) => item.id === id)
      expect(row?.cells.codex.note).toContain('Bloqueia (não verificado)')
      expect(row?.cells['claude-code'].note).not.toContain('não verificado')
    }
  })

  it('sessões novas só existem onde a linha não é indisponível', () => {
    expect(sessionsAvailableIn('claude-code')).toBe(true)
    expect(sessionsAvailableIn('codex')).toBe(true)
    expect(sessionsAvailableIn('cursor')).toBe(false)
    expect(sessionsAvailableIn('gemini-cli')).toBe(false)
  })

  it('devolve uma célula por destino marcado, na ordem dada', () => {
    const rows = coverageFor(['codex', 'cursor'])
    expect(rows).toHaveLength(6)
    expect(rows[0]?.cells.map((item) => item.target)).toEqual(['codex', 'cursor'])
    expect(coverageFor([])[0]?.cells).toEqual([])
  })

  it('o LEIA-ME renderiza as mesmas linhas', () => {
    const bundle = unwrap(
      buildExportBundle(buildExampleTeam({ board: true }), EXPORT_TARGET_IDS, EXPORT_CONTEXT),
    )
    const readme = bundle.files.find((file) => file.path === '.agentis/LEIA-ME.md')?.content ?? ''
    for (const row of EXPORT_COVERAGE) {
      expect(readme).toContain(`| ${row.label} |`)
      for (const id of EXPORT_TARGET_IDS) {
        const cell = row.cells[id]
        expect(readme).toContain(cell.note)
        expect(readme).not.toContain(`${cell.note.split(' ')[0] ?? ''}: ${cell.note}`)
      }
    }
    expect(readme).toContain(
      'Onde há gancho, a edição é bloqueada antes de sobrescrever mudança de outro.',
    )
    expect(readme).toContain('Edição por comando de shell é detectada depois e acusada no quadro.')
    expect(readme).toContain('O resto depende de o agente seguir o protocolo.')
  })
})
