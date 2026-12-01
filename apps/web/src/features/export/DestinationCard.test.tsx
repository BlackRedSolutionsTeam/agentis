import { fireEvent, render, screen } from '@testing-library/react'
import { MotionConfig } from 'motion/react'
import { describe, expect, it, vi } from 'vitest'
import { EXPORT_TARGETS, type ExportTarget, type ExportWarning } from '@agentis/core/export'
import { DestinationCard } from './DestinationCard'
import { WarningList } from './ExportIssues'

function pick(id: string): ExportTarget {
  const target = EXPORT_TARGETS.find((item) => item.id === id)
  if (target === undefined) throw new Error(id)
  return target
}

const claude = pick('claude-code')

function renderCard(props: Partial<Parameters<typeof DestinationCard>[0]> = {}) {
  return render(
    <MotionConfig reducedMotion="always">
      <DestinationCard
        {...props}
        target={props.target ?? claude}
        selected={props.selected ?? true}
        onToggle={props.onToggle ?? (() => undefined)}
      />
    </MotionConfig>,
  )
}

describe('DestinationCard', () => {
  it('mostra o modo de delegação e o selo do quadro, sem "Delegação aproximada"', () => {
    renderCard({ delegationLabel: 'Delegação: despacho central', boardLevel: 'blocks' })
    expect(screen.getByText('Delegação: despacho central')).toBeTruthy()
    expect(screen.getByText('Bloqueia')).toBeTruthy()
    expect(screen.getByText(/Evita edição em conflito:/)).toBeTruthy()
    expect(screen.queryByText(/^Quadro/)).toBeNull()
    expect(screen.queryByText('Delegação aproximada')).toBeNull()
  })

  it('o selo do Cursor é Só protocolo', () => {
    const cursor = EXPORT_TARGETS.find((target) => target.id === 'cursor')
    if (cursor === undefined) throw new Error('cursor')
    renderCard({
      target: cursor,
      boardLevel: 'protocol',
      delegationLabel: 'Delegação: sessões novas',
    })
    expect(screen.getByText('Só protocolo')).toBeTruthy()
    expect(screen.getByText('Delegação: sessões novas')).toBeTruthy()
  })

  it('sem opções não mostra selos e avisa que as sessões não estão disponíveis', () => {
    const warnings: ExportWarning[] = [
      { code: 'sessions-tool', target: 'claude-code', message: 'Sessões indisponíveis.' },
    ]
    renderCard({ warnings })
    expect(screen.queryByText(/^Delegação:/)).toBeNull()
    expect(screen.getByText('Sessões novas indisponíveis')).toBeTruthy()
  })

  it('alterna ao clicar', () => {
    const onToggle = vi.fn()
    renderCard({ onToggle })
    fireEvent.click(screen.getByRole('checkbox'))
    expect(onToggle).toHaveBeenCalledOnce()
  })
})

describe('WarningList', () => {
  it('lista o corte de profundidade como aviso geral e o do quadro por destino', () => {
    const warnings: ExportWarning[] = [
      {
        code: 'delegation-cut',
        message: 'A cadeia A → B tem 2 agentes e a profundidade máxima é 1.',
      },
      { code: 'board-protocol-only', target: 'cursor', message: 'Cursor: só protocolo.' },
    ]
    render(
      <MotionConfig reducedMotion="always">
        <WarningList warnings={warnings} />
      </MotionConfig>,
    )
    fireEvent.click(screen.getByRole('button', { name: /2 avisos/ }))
    expect(screen.getByText(/profundidade máxima/)).toBeTruthy()
    expect(screen.getByText('Cursor: só protocolo.')).toBeTruthy()
  })
})

describe('WarningList: rolagem', () => {
  it('limita a 56 e indica com um degradê que há mais abaixo', () => {
    const warnings: ExportWarning[] = Array.from({ length: 12 }, (_, index) => ({
      code: 'workspace-issue',
      message: `Aviso ${index + 1}`,
    }))
    render(
      <MotionConfig reducedMotion="always">
        <WarningList warnings={warnings} />
      </MotionConfig>,
    )
    fireEvent.click(screen.getByRole('button', { name: /12 avisos/ }))
    const scroller = screen.getByText('Aviso 1').closest('div')
    expect(scroller?.className).toContain('max-h-56')
    expect(scroller?.className).not.toContain('max-h-40')
    const fade = scroller?.nextElementSibling
    expect(fade?.getAttribute('aria-hidden')).toBe('true')
    expect(fade?.className).toContain('bg-gradient-to-t')
  })
})
