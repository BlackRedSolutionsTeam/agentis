import { describe, expect, it } from 'vitest'
import { createTestContext } from '@agentis/core/testing'
import {
  addAgent,
  createWorkspace,
  delegate,
  setExportOptions,
  type Workspace,
} from '@agentis/core'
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

const AT = '2026-11-30T15:00:00.000Z'

describe('planZip', () => {
  it('usa as opções de exportação do workflow', () => {
    const ws = teamOf(4)
    const central = planZip(ws, ['claude-code'], AT)
    expect(central.bundle?.files.some((file) => file.path.startsWith('.agentis/agentes/'))).toBe(
      false,
    )
    expect(central.bundle?.warnings.map((warning) => warning.code)).not.toContain('delegation-cut')

    const changed = setExportOptions(ws, { delegationMode: 'sessions', maxDepth: 3 })
    if (!changed.ok) throw new Error('opções')
    const sessions = planZip(changed.value, ['claude-code'], AT)
    expect(
      sessions.bundle?.files.some((file) => file.path === '.agentis/agentes/agente-1.md'),
    ).toBe(true)
    expect(sessions.bundle?.warnings.map((warning) => warning.code)).toContain('delegation-cut')
  })

  it('com o quadro desligado e sem delegação não gera o runtime', () => {
    const off = setExportOptions(teamOf(1), { board: false })
    if (!off.ok) throw new Error('opções')
    const plan = planZip(off.value, ['claude-code'], AT)
    expect(plan.bundle?.files.some((file) => file.path.startsWith('.agentis/bin'))).toBe(false)
    expect(plan.bundle?.files.some((file) => file.path === '.agentis/agentis.json')).toBe(false)
  })
})
