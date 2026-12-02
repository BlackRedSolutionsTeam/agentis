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

describe('searchWorkspace com escopo', () => {
  it('filtra pelo tipo do item', () => {
    const result = searchWorkspace(team(), 'docs/', { scope: { kind: 'skill' } })
    expect(result.matches.map((match) => [match.slug, match.field])).toEqual([['contrato', 'file']])
    expect(result.total).toBe(1)
  })

  it('filtra pelo slug e pelo campo', () => {
    const ws = team()
    const byField = searchWorkspace(ws, 'docs/', {
      scope: { slug: 'revisor', field: 'instructions' },
    })
    expect(byField.matches.map((match) => [match.slug, match.field, match.line])).toEqual([
      ['revisor', 'instructions', 2],
    ])
    expect(searchWorkspace(ws, 'docs/', { scope: { slug: 'Revisor' } }).total).toBe(2)
  })

  it('field file só procura nos arquivos de apoio', () => {
    const ws = team()
    expect(searchWorkspace(ws, 'contrato', { scope: { field: 'file' } }).total).toBe(0)
    expect(searchWorkspace(ws, 'mcp', { scope: { field: 'file' } }).matches[0]).toMatchObject({
      path: 'references/links.md',
      line: 3,
    })
  })

  it('escopo sem alvo não acha nada', () => {
    expect(searchWorkspace(team(), 'docs/', { scope: { slug: 'ninguem' } })).toEqual({
      matches: [],
      total: 0,
      truncated: false,
    })
  })
})
