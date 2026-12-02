import { describe, expect, it } from 'vitest'
import type { WorkflowSummary } from '@/shared/api/contract'
import {
  arrangeWorkflows,
  filterWorkflows,
  greetingFor,
  parseParams,
  sortWorkflows,
  totalsOf,
  uniqueCopyName,
  writeParams,
} from './dashboardParams'

function item(partial: Partial<WorkflowSummary> & { id: string; name: string }): WorkflowSummary {
  return {
    description: '',
    agentCount: 0,
    skillCount: 0,
    linkCount: 0,
    delegationCount: 0,
    revision: 1,
    createdAt: '2026-11-01T00:00:00.000Z',
    updatedAt: '2026-11-01T00:00:00.000Z',
    lastEditSource: 'web',
    thumbnail: null,
    projectId: null,
    community: null,
    ...partial,
  }
}

const A = item({
  id: 'a',
  name: 'Revisão de código',
  agentCount: 2,
  updatedAt: '2026-11-10T00:00:00.000Z',
  createdAt: '2026-11-03T00:00:00.000Z',
})
const B = item({
  id: 'b',
  name: 'Atendimento',
  agentCount: 5,
  updatedAt: '2026-11-20T00:00:00.000Z',
  createdAt: '2026-11-01T00:00:00.000Z',
})
const C = item({
  id: 'c',
  name: 'Ótimo fluxo',
  description: 'Segurança',
  agentCount: 1,
  updatedAt: '2026-11-15T00:00:00.000Z',
  createdAt: '2026-11-05T00:00:00.000Z',
})

describe('parâmetros da URL', () => {
  it('lê busca e ordem com padrões seguros', () => {
    expect(parseParams(new URLSearchParams('q=teste&ordem=name'))).toEqual({
      q: 'teste',
      sort: 'name',
    })
    expect(parseParams(new URLSearchParams('ordem=invalida'))).toEqual({ q: '', sort: 'updated' })
    expect(parseParams(new URLSearchParams(''))).toEqual({ q: '', sort: 'updated' })
  })

  it('escreve só o que difere do padrão e preserva o resto', () => {
    const base = new URLSearchParams('novo=1')
    expect(writeParams(base, { q: 'abc' }).toString()).toBe('novo=1&q=abc')
    expect(writeParams(new URLSearchParams('q=abc&ordem=name'), { q: '  ' }).toString()).toBe(
      'ordem=name',
    )
    expect(writeParams(new URLSearchParams('ordem=name'), { sort: 'updated' }).toString()).toBe('')
  })
})

describe('busca', () => {
  it('ignora acentos e caixa e olha nome e descrição', () => {
    expect(filterWorkflows([A, B, C], 'revisao').map((i) => i.id)).toEqual(['a'])
    expect(filterWorkflows([A, B, C], 'SEGURANCA').map((i) => i.id)).toEqual(['c'])
    expect(filterWorkflows([A, B, C], '  ').length).toBe(3)
    expect(filterWorkflows([A, B, C], 'xyz')).toEqual([])
  })
})

describe('ordem', () => {
  it('atualizado recentemente', () => {
    expect(sortWorkflows([A, B, C], 'updated').map((i) => i.id)).toEqual(['b', 'c', 'a'])
  })

  it('nome A–Z em português', () => {
    expect(sortWorkflows([A, B, C], 'name').map((i) => i.id)).toEqual(['b', 'c', 'a'])
  })

  it('criado e mais agentes', () => {
    expect(sortWorkflows([A, B, C], 'created').map((i) => i.id)).toEqual(['c', 'a', 'b'])
    expect(sortWorkflows([A, B, C], 'agents').map((i) => i.id)).toEqual(['b', 'a', 'c'])
  })

  it('não altera a lista original', () => {
    const original = [A, B, C]
    sortWorkflows(original, 'name')
    expect(original.map((i) => i.id)).toEqual(['a', 'b', 'c'])
  })

  it('arrangeWorkflows junta busca e ordem', () => {
    expect(arrangeWorkflows([A, B, C], { q: 'o', sort: 'name' }).map((i) => i.id)).toEqual([
      'b',
      'c',
      'a',
    ])
  })
})

describe('textos do painel', () => {
  it('soma os totais', () => {
    expect(totalsOf([A, B, C])).toEqual({ workflows: 3, agents: 8, skills: 0 })
  })

  it('saudação pela hora', () => {
    expect(greetingFor(8, 'Vagner Araújo')).toBe('Bom dia, Vagner')
    expect(greetingFor(14, 'Ana')).toBe('Boa tarde, Ana')
    expect(greetingFor(20, '')).toBe('Boa noite')
    expect(greetingFor(2, 'Ana')).toBe('Boa noite, Ana')
  })

  it('nome de cópia sem repetir', () => {
    expect(uniqueCopyName('A (cópia)', ['A'])).toBe('A (cópia)')
    expect(uniqueCopyName('A (cópia)', ['A (cópia)', 'A (cópia) 2'])).toBe('A (cópia) 3')
  })
})
