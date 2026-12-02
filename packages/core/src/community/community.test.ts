import { describe, expect, it } from 'vitest'
import { buildTeam } from '../teamFixture'
import { createWorkspace } from '../workspaceOps'
import { createTestContext } from '../ops/testContext'
import { canShare, listingPreview } from '.'

describe('listingPreview', () => {
  it('lista agentes com papel, skills e contagem de delegações, sem instruções', () => {
    const { ws } = buildTeam(
      ['Líder', 'Revisor', 'Solo'],
      [[0, 1]],
      [{ name: 'Checklist', users: [1] }],
    )
    const preview = listingPreview(ws)
    expect(preview).toEqual({
      agents: [
        { name: 'Líder', description: 'Descrição de Líder.', role: 'orchestrator' },
        { name: 'Revisor', description: 'Descrição de Revisor.', role: 'subagent' },
        { name: 'Solo', description: 'Descrição de Solo.', role: 'agent' },
      ],
      skills: [{ name: 'Checklist', description: 'Descrição de Checklist.' }],
      delegationCount: 1,
    })
    expect(JSON.stringify(preview)).not.toContain('Instruções')
    expect(JSON.stringify(preview)).not.toContain('Faça.')
  })

  it('workflow vazio dá listas vazias', () => {
    const created = createWorkspace('Vazio', createTestContext())
    if (!created.ok) throw new Error('falhou')
    expect(listingPreview(created.value)).toEqual({ agents: [], skills: [], delegationCount: 0 })
  })
})

describe('canShare', () => {
  it('aceita workflow com pelo menos um agente', () => {
    const { ws } = buildTeam(['Único'], [])
    expect(canShare(ws).ok).toBe(true)
  })

  it('recusa workflow sem agente', () => {
    const created = createWorkspace('Vazio', createTestContext())
    if (!created.ok) throw new Error('falhou')
    const result = canShare(created.value)
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.error.code).toBe('listing-empty')
  })
})
