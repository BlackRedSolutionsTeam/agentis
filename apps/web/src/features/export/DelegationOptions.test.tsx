import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { MotionConfig } from 'motion/react'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { DEFAULT_EXPORT_OPTIONS, type ExportOptions, type ExportOptionsPatch } from '@agentis/core'
import { DelegationOptions } from './DelegationOptions'

function Harness({
  hasDelegation = true,
  codexSelected = false,
  initial = DEFAULT_EXPORT_OPTIONS,
  spy,
}: {
  hasDelegation?: boolean
  codexSelected?: boolean
  initial?: ExportOptions
  spy?: (patch: ExportOptionsPatch) => void
}) {
  const [options, setOptions] = useState(initial)
  return (
    <MotionConfig reducedMotion="always">
      <DelegationOptions
        options={options}
        hasDelegation={hasDelegation}
        codexSelected={codexSelected}
        onChange={(patch) => {
          spy?.(patch)
          setOptions((current) => ({ ...current, ...patch }))
        }}
      />
    </MotionConfig>
  )
}

describe('DelegationOptions', () => {
  it('sem delegação mostra só o quadro de coordenação', () => {
    render(<Harness hasDelegation={false} />)
    expect(screen.queryByRole('radiogroup', { name: 'Modo de delegação' })).toBeNull()
    expect(screen.queryByLabelText('Profundidade máxima')).toBeNull()
    expect(
      screen.getByRole('switch', { name: 'Quadro de coordenação' }).getAttribute('aria-checked'),
    ).toBe('true')
  })

  it('com delegação mostra os dois modos, a profundidade e o quadro', () => {
    render(<Harness />)
    const group = screen.getByRole('radiogroup', { name: 'Modo de delegação' })
    expect(
      within(group)
        .getByRole('radio', { name: /Despacho central \(recomendado\)/ })
        .getAttribute('aria-checked'),
    ).toBe('true')
    expect(
      within(group)
        .getByRole('radio', { name: /Sessões novas \(avançado\)/ })
        .getAttribute('aria-checked'),
    ).toBe('false')
    expect(screen.getByLabelText('Profundidade máxima')).toBeTruthy()
  })

  it('cada opção descreve o efeito por aria-describedby', () => {
    render(<Harness />)
    const radio = screen.getByRole('radio', { name: /Despacho central/ })
    const description = document.getElementById(radio.getAttribute('aria-describedby') ?? '')
    expect(description?.textContent).toContain(
      'O agente principal chama os outros, um de cada vez.',
    )
    const sw = screen.getByRole('switch', { name: 'Quadro de coordenação' })
    expect(
      document.getElementById(sw.getAttribute('aria-describedby') ?? '')?.textContent,
    ).toContain('não pisarem em mudanças suas ou de outro agente')
  })

  it('trocar para Sessões novas mostra os campos e voltar os esconde', async () => {
    render(<Harness codexSelected />)
    expect(screen.queryByLabelText('Tempo por delegação (min)')).toBeNull()
    fireEvent.click(screen.getByRole('radio', { name: /Sessões novas/ }))
    expect(screen.getByLabelText('Tempo por delegação (min)')).toBeTruthy()
    expect(screen.getByLabelText('Comandos liberados nas sessões')).toBeTruthy()
    expect(
      screen.getByRole('switch', { name: 'Permitir internet nas sessões do Codex' }),
    ).toBeTruthy()
    fireEvent.click(screen.getByRole('radio', { name: /Despacho central/ }))
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 400))
    })
    expect(screen.queryByLabelText('Tempo por delegação (min)')).toBeNull()
  })

  it('a rede do Codex só aparece com o Codex marcado', () => {
    render(<Harness initial={{ ...DEFAULT_EXPORT_OPTIONS, delegationMode: 'sessions' }} />)
    expect(
      screen.queryByRole('switch', { name: 'Permitir internet nas sessões do Codex' }),
    ).toBeNull()
  })

  it('prende a profundidade entre 2 e 10', () => {
    const spy = vi.fn()
    render(<Harness spy={spy} />)
    const range = screen.getByLabelText('Profundidade máxima')
    expect(range.getAttribute('min')).toBe('2')
    expect(range.getAttribute('max')).toBe('10')
    fireEvent.change(range, { target: { value: '15' } })
    fireEvent.change(range, { target: { value: '0' } })
    fireEvent.change(range, { target: { value: '7' } })
    const depths = spy.mock.calls.map((call) => (call[0] as ExportOptionsPatch).maxDepth)
    expect(depths.every((depth) => depth !== undefined && depth >= 2 && depth <= 10)).toBe(true)
    expect(depths.at(-1)).toBe(7)
  })

  it('cada mudança chama onChange com o patch parcial', () => {
    const spy = vi.fn()
    render(<Harness spy={spy} />)
    fireEvent.click(screen.getByRole('switch', { name: 'Quadro de coordenação' }))
    fireEvent.click(screen.getByRole('radio', { name: /Sessões novas/ }))
    expect(spy).toHaveBeenNthCalledWith(1, { board: false })
    expect(spy).toHaveBeenNthCalledWith(2, { delegationMode: 'sessions' })
  })

  it('adiciona e remove comandos liberados, recusando os inválidos', () => {
    const spy = vi.fn()
    render(
      <Harness spy={spy} initial={{ ...DEFAULT_EXPORT_OPTIONS, delegationMode: 'sessions' }} />,
    )
    const input = screen.getByLabelText('Comandos liberados nas sessões')
    fireEvent.change(input, { target: { value: 'npm test' } })
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(spy).toHaveBeenLastCalledWith({ allowedCommands: ['npm test'] })
    fireEvent.change(input, { target: { value: 'rm (x)' } })
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(screen.getByRole('alert').textContent).toContain('Comando inválido')
    expect(spy).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByRole('button', { name: 'Remover npm test' }))
    expect(spy).toHaveBeenLastCalledWith({ allowedCommands: [] })
  })

  it('o modo é um radiogroup com tabindex móvel e setas, Home e End', () => {
    const spy = vi.fn()
    render(<Harness spy={spy} />)
    const central = screen.getByRole('radio', { name: /Despacho central/ })
    const sessions = screen.getByRole('radio', { name: /Sessões novas/ })
    expect(central.getAttribute('tabindex')).toBe('0')
    expect(sessions.getAttribute('tabindex')).toBe('-1')
    fireEvent.keyDown(central, { key: 'ArrowRight' })
    expect(spy).toHaveBeenLastCalledWith({ delegationMode: 'sessions' })
    expect(document.activeElement).toBe(sessions)
    expect(sessions.getAttribute('tabindex')).toBe('0')
    fireEvent.keyDown(sessions, { key: 'ArrowDown' })
    expect(spy).toHaveBeenLastCalledWith({ delegationMode: 'central' })
    fireEvent.keyDown(central, { key: 'End' })
    expect(spy).toHaveBeenLastCalledWith({ delegationMode: 'sessions' })
    fireEvent.keyDown(sessions, { key: 'Home' })
    expect(spy).toHaveBeenLastCalledWith({ delegationMode: 'central' })
    fireEvent.keyDown(central, { key: 'ArrowLeft' })
    expect(spy).toHaveBeenLastCalledWith({ delegationMode: 'sessions' })
    const calls = spy.mock.calls.length
    fireEvent.keyDown(sessions, { key: 'a' })
    expect(spy).toHaveBeenCalledTimes(calls)
  })

  it('os textos de ajuda não usam jargão e dizem os limites', () => {
    render(
      <Harness codexSelected initial={{ ...DEFAULT_EXPORT_OPTIONS, delegationMode: 'sessions' }} />,
    )
    expect(
      screen.getByText('Máximo de agentes encadeados (2 a 10). Acima disso o pedido é recusado.'),
    ).toBeTruthy()
    expect(screen.getByText('Depois disso a sessão é encerrada. De 1 a 60.')).toBeTruthy()
    expect(screen.getByText(/roda sem pedir sua confirmação no Claude/)).toBeTruthy()
    expect(screen.queryByText(/Funciona em todas/)).toBeNull()
  })

  it('o controle deslizante tem altura de 24 px e os botões de alternar têm área de toque de 44 px', () => {
    render(<Harness />)
    expect(screen.getByLabelText('Profundidade máxima').className).toContain('h-6')
    expect(screen.getByRole('switch', { name: 'Quadro de coordenação' }).className).toContain(
      'after:size-11',
    )
  })
})
