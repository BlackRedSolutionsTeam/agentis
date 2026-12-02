import { describe, expect, it } from 'vitest'
import { applyOps, opSchema } from './commands'
import { diffWorkspaces, summarizeDiff } from './diffWorkspaces'
import { createWorkspace } from './workspaceOps'
import type { Workspace } from './types'

function apply(ws: Workspace, items: unknown[]): Workspace {
  const result = applyOps(
    ws,
    items.map((item) => opSchema.parse(item)),
    { autoLayout: false },
  )
  if (!result.ok) throw new Error(JSON.stringify(result.error))
  return result.value.workspace
}

function base(): Workspace {
  const created = createWorkspace('Time')
  if (!created.ok) throw new Error(created.error.message)
  return apply(created.value, [
    { op: 'create_agent', name: 'Orquestrador', description: 'Coordena.' },
    { op: 'create_agent', name: 'Revisor', description: 'Revisa.' },
    { op: 'create_agent', name: 'Juiz', description: 'Julga.' },
    {
      op: 'create_skill',
      name: 'Concluir etapa',
      description: 'Fecha.',
      files: [
        { path: 'refs/a.md', content: 'a' },
        { path: 'refs/b.md', content: 'b' },
      ],
    },
    { op: 'delegate', from: 'orquestrador', to: 'revisor', step: 1 },
    { op: 'delegate', from: 'orquestrador', to: 'juiz', step: 2 },
    { op: 'link_skill', agent: 'revisor', skill: 'concluir-etapa' },
  ])
}

describe('diffWorkspaces', () => {
  it('documentos iguais não têm diferença', () => {
    const ws = base()
    const diff = diffWorkspaces(ws, ws)
    expect(diff).toEqual({
      workflow: [],
      agents: { added: [], removed: [], changed: [] },
      skills: { added: [], removed: [], changed: [] },
      links: { added: [], removed: [] },
      delegations: { added: [], removed: [], stepChanged: [] },
    })
    expect(summarizeDiff(diff)).toBe('no changes')
  })

  it('casa itens por id e descreve cada mudança', () => {
    const from = base()
    const to = apply(from, [
      { op: 'update_workflow', set: { description: 'Equipe nova.' } },
      { op: 'update_agent', agent: 'revisor', set: { slug: 'revisor-a', description: 'Outro.' } },
      { op: 'update_agent', agent: 'juiz', set: { model: 'opus' } },
      { op: 'delete_agent', agent: 'orquestrador' },
      { op: 'create_agent', name: 'Relator', description: 'Relata.' },
      { op: 'delegate', from: 'juiz', to: 'relator', step: 3 },
      { op: 'link_skill', agent: 'juiz', skill: 'concluir-etapa' },
      {
        op: 'update_skill',
        skill: 'concluir-etapa',
        set: { slug: 'juntar-partes' },
        removeFiles: ['refs/a.md'],
        upsertFiles: [
          { path: 'refs/b.md', content: 'b2' },
          { path: 'refs/c.md', content: 'c' },
        ],
      },
    ])
    const diff = diffWorkspaces(from, to)
    expect(diff.workflow).toEqual([{ field: 'description', from: '', to: 'Equipe nova.' }])
    expect(diff.agents.added).toEqual(['relator'])
    expect(diff.agents.removed).toEqual(['orquestrador'])
    expect(diff.agents.changed).toEqual([
      { slug: 'revisor-a', fields: ['slug', 'description'] },
      { slug: 'juiz', fields: ['model'] },
    ])
    expect(diff.skills.changed).toEqual([
      {
        slug: 'juntar-partes',
        fields: ['slug', 'files'],
        files: { added: ['refs/c.md'], removed: ['refs/a.md'], changed: ['refs/b.md'] },
      },
    ])
    expect(diff.links).toEqual({ added: ['juiz -> juntar-partes'], removed: [] })
    expect(diff.delegations).toEqual({
      added: ['juiz -> relator'],
      removed: ['orquestrador -> revisor', 'orquestrador -> juiz'],
      stepChanged: [],
    })
    expect(summarizeDiff(diff)).toBe(
      'workflow description changed; 1 agent added, 1 removed, 1 renamed, 1 changed; 1 skill renamed; 1 link added; 1 delegation added, 2 removed',
    )
  })

  it('mostra mudança de etapa e opções de exportação chave a chave', () => {
    const from = base()
    const to = apply(from, [
      { op: 'delegate', from: 'orquestrador', to: 'juiz', step: 3 },
      { op: 'update_workflow', set: { exportOptions: { maxDepth: 4 } } },
    ])
    const diff = diffWorkspaces(from, to)
    expect(diff.delegations.stepChanged).toEqual([
      { delegation: 'orquestrador -> juiz', from: 2, to: 3 },
    ])
    expect(diff.workflow).toEqual([
      { field: 'exportOptions.maxDepth', from: from.exportOptions.maxDepth, to: 4 },
    ])
    expect(summarizeDiff(diff)).toBe(
      'workflow exportOptions.maxDepth changed; 1 delegation with a new step',
    )
  })

  it('ignora posição e datas dos itens', () => {
    const from = base()
    const to = apply(from, [
      { op: 'update_agent', agent: 'juiz', set: { position: { x: 9, y: 9 } } },
    ])
    expect(diffWorkspaces(from, to).agents.changed).toEqual([])
  })
})
