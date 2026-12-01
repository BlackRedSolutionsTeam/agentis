import { fireEvent, render, screen, within } from '@testing-library/react'
import { MotionConfig } from 'motion/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CoverageTable } from './CoverageTable'

function renderTable(props: Parameters<typeof CoverageTable>[0]) {
  return render(
    <MotionConfig reducedMotion="always">
      <CoverageTable {...props} />
    </MotionConfig>,
  )
}

describe('CoverageTable', () => {
  it('tem uma coluna por destino marcado, com os selos certos', () => {
    renderTable({ targets: ['claude-code', 'cursor'], hasDelegation: true, board: true })
    const headers = screen.getAllByRole('columnheader').map((cell) => cell.textContent)
    expect(headers).toContain('Claude Code')
    expect(headers).toContain('Cursor')
    expect(headers).not.toContain('Codex')
    const before = screen.getByRole('row', { name: /Bloqueio antes de editar/ })
    const cells = within(before).getAllByRole('cell')
    expect(cells.map((cell) => cell.textContent)).toEqual(['Bloqueia', 'Só protocolo'])
    const sessions = screen.getByRole('row', { name: /Sessões novas/ })
    expect(
      within(sessions)
        .getAllByRole('cell')
        .map((cell) => cell.textContent),
    ).toEqual(['Sim', 'Não disponível'])
    const shell = screen.getByRole('row', { name: /Edição por comando de shell/ })
    expect(
      within(shell)
        .getAllByRole('cell')
        .map((cell) => cell.textContent),
    ).toEqual(['Detecta depois', 'Detecta depois'])
  })

  it('esconde as linhas de modo sem delegação e as de quadro com o quadro desligado', () => {
    const { unmount } = renderTable({ targets: ['codex'], hasDelegation: false, board: true })
    expect(screen.queryByRole('row', { name: /Sessões novas/ })).toBeNull()
    expect(screen.getByRole('row', { name: /Bloqueio antes de editar/ })).toBeTruthy()
    unmount()
    renderTable({ targets: ['codex'], hasDelegation: true, board: false })
    expect(screen.getByRole('row', { name: /Sessões novas/ })).toBeTruthy()
    expect(screen.queryByRole('row', { name: /Bloqueio antes de editar/ })).toBeNull()
  })

  it('não renderiza nada sem destino ou sem linhas', () => {
    const { container } = renderTable({ targets: [], hasDelegation: true, board: true })
    expect(container.textContent).toBe('')
  })

  it('explica os selos numa legenda sob a tabela', () => {
    renderTable({ targets: ['codex'], hasDelegation: true, board: true })
    expect(
      screen.getByText(
        'Bloqueia = impede a edição indevida · Detecta depois = avisa depois que mexeram · Só protocolo = o agente precisa obedecer, nada o impede',
      ),
    ).toBeTruthy()
  })

  it('a nota de cada célula abre por botão, alcançável pelo teclado', () => {
    renderTable({ targets: ['codex'], hasDelegation: true, board: true })
    const row = screen.getByRole('row', { name: /Bloqueio antes de editar/ })
    const button = within(row).getByRole('button', { name: 'Bloqueia' })
    expect(button.getAttribute('aria-expanded')).toBe('false')
    expect(within(row).queryByText(/não verificado/)).toBeNull()
    fireEvent.click(button)
    expect(button.getAttribute('aria-expanded')).toBe('true')
    const note = within(row).getByText(/Bloqueia \(não verificado\)/)
    expect(button.getAttribute('aria-controls')).toBe(note.id)
  })
})

describe('CoverageTable no celular', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('vira um cartão por ferramenta, sem tabela', () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query === '(max-width: 639px)',
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }))
    renderTable({ targets: ['claude-code', 'cursor'], hasDelegation: true, board: true })
    expect(screen.queryByRole('table')).toBeNull()
    expect(screen.getByRole('heading', { name: 'Claude Code' })).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Cursor' })).toBeTruthy()
    expect(screen.getAllByText('Impede editar arquivo que já tinha mudança sua')).toHaveLength(2)
    const first = screen.getAllByRole('button', { name: 'Bloqueia' })[0]
    if (first === undefined) throw new Error('selo')
    fireEvent.click(first)
    expect(first.getAttribute('aria-expanded')).toBe('true')
  })
})
