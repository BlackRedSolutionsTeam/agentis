import { describe, expect, it } from 'vitest'
import { applyOps, opSchema } from './commands'
import { searchWorkspace } from './searchWorkspace'
import { createWorkspace } from './workspaceOps'
import type { Workspace } from './types'

function team(): Workspace {
  const created = createWorkspace('Time')
  if (!created.ok) throw new Error(created.error.message)
  const result = applyOps(
    created.value,
    [
      {
        op: 'create_agent',
        name: 'Revisor',
        description: 'Lê docs/.',
        instructions: 'Primeira linha\nConsulte docs/api.md antes.',
      },
      {
        op: 'create_skill',
        name: 'Contrato',
        description: 'Contrato da API.',
        instructions: 'Nada aqui',
        files: [{ path: 'references/links.md', content: 'a\nb\nver DOCS/mcp.md' }],
      },
    ].map((item) => opSchema.parse(item)),
  )
  if (!result.ok) throw new Error(result.error.message)
  return result.value.workspace
}

describe('searchWorkspace', () => {
  it('devolve cada linha que cita o texto, com campo, arquivo e número da linha', () => {
    const result = searchWorkspace(team(), 'docs/')
    expect(result.total).toBe(3)
    expect(result.truncated).toBe(false)
    expect(
      result.matches.map((match) => [match.slug, match.field, match.path ?? null, match.line]),
    ).toEqual([
      ['revisor', 'description', null, 1],
      ['revisor', 'instructions', null, 2],
      ['contrato', 'file', 'references/links.md', 3],
    ])
    expect(result.matches[1]?.text).toBe('Consulte docs/api.md antes.')
  })

  it('respeita maiúsculas quando pedido e corta no limite', () => {
    expect(searchWorkspace(team(), 'docs/', { caseSensitive: true }).total).toBe(2)
    const limited = searchWorkspace(team(), 'docs/', { limit: 1 })
    expect(limited.matches).toHaveLength(1)
    expect(limited.total).toBe(3)
    expect(limited.truncated).toBe(true)
  })

  it('recorta linhas longas em volta do trecho', () => {
    const created = createWorkspace('Time')
    if (!created.ok) throw new Error(created.error.message)
    const long = `${'x'.repeat(500)}ALVO${'y'.repeat(500)}`
    const result = applyOps(created.value, [
      opSchema.parse({ op: 'create_agent', name: 'A', instructions: long }),
    ])
    if (!result.ok) throw new Error(result.error.message)
    const [match] = searchWorkspace(result.value.workspace, 'alvo').matches
    expect(match?.text).toContain('ALVO')
    expect(match?.text.length).toBeLessThanOrEqual(242)
  })
})
