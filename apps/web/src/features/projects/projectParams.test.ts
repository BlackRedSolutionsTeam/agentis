import { describe, expect, it } from 'vitest'
import type { ProjectList, ProjectSummary, WorkflowSummary } from '@/shared/api/contract'
import {
  deletionSummary,
  groupByProject,
  isStaleFilter,
  matchProjects,
  moveWorkflows,
  nameTaken,
  parseProjectFilter,
  projectFilterPath,
  recountProjects,
  reorderProjects,
  workflowsInFilter,
  writeProjectFilter,
} from './projectParams'

const A = '0193a000-0000-7000-8000-00000000000a'
const B = '0193a000-0000-7000-8000-00000000000b'
const C = '0193a000-0000-7000-8000-00000000000c'

function project(id: string, name: string, position: number, workflowCount = 0): ProjectSummary {
  return {
    id,
    name,
    color: 'cyan',
    position,
    workflowCount,
    createdAt: '2026-12-01T12:00:00.000Z',
    updatedAt: '2026-12-01T12:00:00.000Z',
  }
}

function workflow(id: string, projectId: string | null): WorkflowSummary {
  return {
    id,
    name: id,
    description: '',
    agentCount: 0,
    skillCount: 0,
    linkCount: 0,
    delegationCount: 0,
    revision: 1,
    createdAt: '2026-12-01T12:00:00.000Z',
    updatedAt: '2026-12-01T12:00:00.000Z',
    lastEditSource: 'web',
    thumbnail: null,
    projectId,
    community: null,
  }
}

describe('filtro de projeto na URL', () => {
  it('sem parâmetro é "Todos"', () => {
    expect(parseProjectFilter(new URLSearchParams(''))).toEqual({ kind: 'all' })
    expect(parseProjectFilter(new URLSearchParams('projeto='))).toEqual({ kind: 'all' })
  })

  it('lê "sem" e um id de projeto', () => {
    expect(parseProjectFilter(new URLSearchParams('projeto=sem'))).toEqual({ kind: 'none' })
    expect(parseProjectFilter(new URLSearchParams(`projeto=${A}`))).toEqual({
      kind: 'project',
      id: A,
    })
  })

  it('valor estranho cai em "Todos"', () => {
    expect(parseProjectFilter(new URLSearchParams('projeto=<script>'))).toEqual({ kind: 'all' })
    expect(parseProjectFilter(new URLSearchParams(`projeto=${'a'.repeat(80)}`))).toEqual({
      kind: 'all',
    })
  })

  it('escreve o filtro sem perder busca e ordem', () => {
    const current = new URLSearchParams('q=time&ordem=name')
    expect(writeProjectFilter(current, { kind: 'project', id: A }).toString()).toBe(
      `q=time&ordem=name&projeto=${A}`,
    )
    expect(writeProjectFilter(current, { kind: 'none' }).get('projeto')).toBe('sem')
    const back = writeProjectFilter(new URLSearchParams(`projeto=${A}&q=x`), { kind: 'all' })
    expect(back.toString()).toBe('q=x')
  })

  it('monta o caminho do painel filtrado', () => {
    expect(projectFilterPath(A)).toBe(`/app?projeto=${A}`)
    expect(projectFilterPath(null)).toBe('/app?projeto=sem')
  })

  it('projeto inexistente é filtro vencido só depois de carregar a lista', () => {
    const filter = { kind: 'project', id: C } as const
    expect(isStaleFilter(filter, undefined)).toBe(false)
    expect(isStaleFilter(filter, [project(A, 'Acme', 1)])).toBe(true)
    expect(isStaleFilter({ kind: 'project', id: A }, [project(A, 'Acme', 1)])).toBe(false)
    expect(isStaleFilter({ kind: 'none' }, [])).toBe(false)
  })
})

describe('agrupar e filtrar workflows', () => {
  const projects = [project(A, 'Acme', 1), project(B, 'Beta', 2)]
  const items = [workflow('w1', A), workflow('w2', null), workflow('w3', B), workflow('w4', C)]

  it('uma seção por projeto na ordem e "Sem projeto" por último', () => {
    const groups = groupByProject(projects, items)
    expect(groups.map((group) => group.key)).toEqual([A, B, 'none'])
    expect(groups.map((group) => group.items.map((item) => item.id))).toEqual([
      ['w1'],
      ['w3'],
      ['w2', 'w4'],
    ])
  })

  it('projeto vazio ainda tem seção', () => {
    const groups = groupByProject([...projects, project(C, 'Vazio', 3)], [])
    expect(groups.map((group) => group.items.length)).toEqual([0, 0, 0, 0])
  })

  it('workflow de projeto excluído aparece em "Sem projeto"', () => {
    const ids = new Set([A, B])
    expect(workflowsInFilter(items, { kind: 'none' }, ids).map((item) => item.id)).toEqual([
      'w2',
      'w4',
    ])
    expect(workflowsInFilter(items, { kind: 'project', id: A }, ids)).toHaveLength(1)
    expect(workflowsInFilter(items, { kind: 'all' }, ids)).toHaveLength(4)
  })

  it('mover troca o projeto só dos escolhidos e recontar acompanha', () => {
    const moved = moveWorkflows(items, ['w2', 'w3'], A)
    expect(moved.map((item) => item.projectId)).toEqual([A, A, A, C])
    const list: ProjectList = { items: projects, unassignedCount: 2 }
    const recount = recountProjects(list, moved)
    expect(recount.items.map((item) => item.workflowCount)).toEqual([3, 0])
    expect(recount.unassignedCount).toBe(1)
  })
})

describe('reordenar projetos', () => {
  const projects = [project(A, 'Acme', 1), project(B, 'Beta', 2), project(C, 'Gama', 3)]

  it('levar o último para o início manda after nulo', () => {
    const plan = reorderProjects(projects, C, A)
    expect(plan?.after).toBeNull()
    expect(plan?.projects.map((item) => item.id)).toEqual([C, A, B])
  })

  it('levar o primeiro para o fim manda o último como after', () => {
    const plan = reorderProjects(projects, A, null)
    expect(plan?.after).toBe(C)
    expect(plan?.projects.map((item) => item.id)).toEqual([B, C, A])
  })

  it('soltar no mesmo lugar não faz nada', () => {
    expect(reorderProjects(projects, B, C)).toBeNull()
    expect(reorderProjects(projects, B, B)).toBeNull()
    expect(reorderProjects(projects, 'x', A)).toBeNull()
  })
})

describe('textos e busca', () => {
  it('confirmação cita quantos workflows vão para "Sem projeto"', () => {
    expect(deletionSummary('Acme', 3)).toContain('3 workflows vão para "Sem projeto"')
    expect(deletionSummary('Acme', 1)).toContain('1 workflow vai para "Sem projeto"')
    expect(deletionSummary('Acme', 0)).toContain('vazio')
  })

  it('busca e nome repetido ignoram acentos e caixa', () => {
    const list = [project(A, 'Ação Rápida', 1), project(B, 'Beta', 2)]
    expect(matchProjects(list, 'acao').map((item) => item.id)).toEqual([A])
    expect(nameTaken(list, ' ação rápida ')).toBe(true)
    expect(nameTaken(list, 'Ação Rápida', A)).toBe(false)
  })
})
