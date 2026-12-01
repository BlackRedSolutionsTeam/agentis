import { fireEvent, render, screen } from '@testing-library/react'
import { MotionConfig } from 'motion/react'
import { describe, expect, it, vi } from 'vitest'
import { createTestContext } from '@agentis/core/testing'
import {
  addAgent,
  createWorkspace,
  delegate,
  setExportOptions,
  type Workspace,
} from '@agentis/core'
import { ExportZipPanel } from './ExportZipPanel'
import { planZip } from './planZip'

function teamOf(count: number): Workspace {
  const ctx = createTestContext()
  const created = createWorkspace('Cadeia', ctx)
  if (!created.ok) throw new Error('workspace')
  let ws = created.value
  const ids: string[] = []
  for (let index = 1; index <= count; index += 1) {
    const added = addAgent(
      ws,
      { name: `Agente ${index}`, description: 'Faz algo.', instructions: 'Faça.' },
      ctx,
    )
    if (!added.ok) throw new Error('agente')
    ws = added.value.workspace
    ids.push(added.value.item.id)
  }
  ids.slice(1).forEach((to, index) => {
    const done = delegate(ws, ids[index] ?? '', to, ctx)
    if (!done.ok) throw new Error('delegação')
    ws = done.value.workspace
  })
  return ws
}

function renderPanel(workspace: Workspace, targets: Parameters<typeof planZip>[1]) {
  const plan = planZip(workspace, targets, '2026-11-30T15:00:00.000Z')
  return render(
    <MotionConfig reducedMotion="always">
      <ExportZipPanel
        workspace={workspace}
        targets={targets}
        plan={plan}
        onToggleTarget={() => undefined}
        onSetTargets={() => undefined}
        onPickIssue={() => undefined}
        onChangeOptions={() => undefined}
      />
    </MotionConfig>,
  )
}

describe('ExportZipPanel', () => {
  it('a tabela de garantias não tem rolagem própria', () => {
    const { container } = renderPanel(teamOf(2), ['claude-code'])
    expect(screen.getByRole('table')).toBeTruthy()
    expect(container.querySelector('.max-h-44')).toBeNull()
  })

  it('o selo "Delegação: despacho central" só aparece em sessões novas num destino sem suporte', () => {
    const central = renderPanel(teamOf(2), ['claude-code'])
    expect(screen.queryByText('Delegação: despacho central')).toBeNull()
    central.unmount()

    const changed = setExportOptions(teamOf(2), { delegationMode: 'sessions' })
    if (!changed.ok) throw new Error('opções')
    renderPanel(changed.value, ['claude-code', 'cursor'])
    expect(screen.getAllByText('Delegação: despacho central')).toHaveLength(2)
  })

  it('o resumo do celular conta os avisos e rola até a tabela', () => {
    const scrollIntoView = vi.fn()
    Element.prototype.scrollIntoView = scrollIntoView
    const changed = setExportOptions(teamOf(2), { delegationMode: 'sessions' })
    if (!changed.ok) throw new Error('opções')
    renderPanel(changed.value, ['cursor'])
    const summary = screen.getByRole('button', { name: /Garantia por ferramenta/ })
    expect(summary.textContent).toMatch(/\d+ avisos?/)
    expect(summary.className).toContain('sm:hidden')
    fireEvent.click(summary)
    expect(scrollIntoView).toHaveBeenCalledOnce()
  })

  it('o botão Limpar tem 32 px de altura', () => {
    renderPanel(teamOf(1), ['claude-code'])
    expect(screen.getByRole('button', { name: 'Selecionar tudo' }).className).toContain('h-8')
  })
})
