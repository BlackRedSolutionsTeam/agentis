import { describe, expect, it } from 'vitest'
import { applyOps } from '../commands/applyOps'
import { opSchema } from '../commands/opSchema'
import { buildTeam } from '../teamFixture'
import type { Workspace } from '../types'
import { createWorkspace } from '../workspaceOps'
import { renderRunPlan, runPlanOf } from './runPlan'

function build(items: unknown[]): Workspace {
  const created = createWorkspace('Revisão')
  if (!created.ok) throw new Error(created.error.message)
  const result = applyOps(
    created.value,
    items.map((item) => opSchema.parse(item)),
  )
  if (!result.ok) throw new Error(JSON.stringify(result.error))
  return result.value.workspace
}

const REVIEW = [
  { op: 'create_agent', ref: 'orq', name: 'Orquestrador', slug: 'orq', model: 'opus' },
  { op: 'create_agent', ref: 'b', name: 'Revisor B', slug: 'rev-b', tools: ['Read'] },
  { op: 'create_agent', ref: 'a', name: 'Revisor A', slug: 'rev-a', model: 'sonnet' },
  { op: 'create_agent', ref: 'juiz', name: 'Juiz', slug: 'juiz', tools: ['Read'] },
  { op: 'create_agent', ref: 'rel', name: 'Relator', slug: 'relator', tools: ['Edit'] },
  { op: 'create_agent', ref: 'aj', name: 'Ajudante', slug: 'ajudante', model: 'haiku' },
  { op: 'create_agent', ref: 'pq', name: 'Pesquisa', slug: 'pesquisa' },
  { op: 'delegate', from: '$orq', to: '$juiz', step: 2 },
  { op: 'delegate', from: '$orq', to: '$a', step: 1 },
  { op: 'delegate', from: '$orq', to: '$rel', step: 3 },
  { op: 'delegate', from: '$orq', to: '$b', step: 1 },
  { op: 'delegate', from: '$orq', to: '$aj' },
  { op: 'delegate', from: '$a', to: '$pq', step: 1 },
  { op: 'delegate', from: '$a', to: '$aj' },
]

describe('runPlanOf', () => {
  it('agrupa as delegações da entrada por etapa, na ordem de criação dos agentes', () => {
    const plan = runPlanOf(build(REVIEW))
    expect(plan.entry).toBe('orq')
    expect(plan.entries).toEqual(['orq'])
    expect(plan.maxConcurrency).toBe(3)
    expect(plan.delegationMode).toBe('central')
    expect(plan.inputs).toEqual([])
    expect(plan.stages).toEqual([
      {
        step: 1,
        agents: [
          { slug: 'rev-b', name: 'Revisor B', model: '', edits: false },
          { slug: 'rev-a', name: 'Revisor A', model: 'sonnet', edits: false },
        ],
      },
      { step: 2, agents: [{ slug: 'juiz', name: 'Juiz', model: '', edits: false }] },
      { step: 3, agents: [{ slug: 'relator', name: 'Relator', model: '', edits: true }] },
    ])
  })

  it('separa as delegações sem etapa e as de sub-agentes', () => {
    const plan = runPlanOf(build(REVIEW))
    expect(plan.onDemand).toEqual([{ slug: 'ajudante', name: 'Ajudante', model: 'haiku' }])
    expect(plan.nested).toEqual([
      {
        from: 'rev-a',
        to: [
          { slug: 'pesquisa', step: 1 },
          { slug: 'ajudante', step: null },
        ],
      },
    ])
  })

  it('com várias entradas não escolhe uma e põe tudo em nested', () => {
    const { ws } = buildTeam(['Redator', 'Revisor', 'Tradutor'], [[1, 2]])
    const plan = runPlanOf(ws)
    expect(plan.entry).toBeNull()
    expect(plan.entries).toEqual(['redator', 'revisor'])
    expect(plan.stages).toEqual([])
    expect(plan.onDemand).toEqual([])
    expect(plan.nested).toEqual([{ from: 'revisor', to: [{ slug: 'tradutor', step: null }] }])
  })

  it('leva maxConcurrency e inputs do workflow', () => {
    const ws = build([
      ...REVIEW,
      {
        op: 'update_workflow',
        set: {
          exportOptions: { maxConcurrency: 5 },
          inputs: [{ name: 'pr', description: 'Número do PR.', required: true, example: '12' }],
        },
      },
    ])
    const plan = runPlanOf(ws)
    expect(plan.maxConcurrency).toBe(5)
    expect(plan.inputs).toEqual([
      { name: 'pr', description: 'Número do PR.', required: true, example: '12' },
    ])
  })
})

describe('renderRunPlan', () => {
  it('escreve as etapas em português com modelo e o limite de agentes ao mesmo tempo', () => {
    const text = renderRunPlan(runPlanOf(build(REVIEW)))
    expect(text).toContain('Entrada: `orq`.')
    expect(text).toContain(
      '- Etapa 1 → `rev-b`, `rev-a` (modelo `sonnet`)\n- Etapa 2 → `juiz`\n- Etapa 3 → `relator` (edita arquivos)',
    )
    expect(text).toContain('- Sob demanda → `ajudante` (modelo `haiku`)')
    expect(text).toContain('- `rev-a` delega a `pesquisa` (etapa 1), `ajudante`')
    expect(text).toContain('no máximo 3 agentes ao mesmo tempo')
  })

  it('lista as entradas quando há mais de uma', () => {
    const { ws } = buildTeam(['Redator', 'Tradutor'], [])
    expect(renderRunPlan(runPlanOf(ws))).toContain('Entradas: `redator`, `tradutor`.')
  })

  it('só marca como quem edita o agente com Edit, MultiEdit ou NotebookEdit', () => {
    const plan = runPlanOf(
      build([
        { op: 'create_agent', ref: 'orq', name: 'Orquestrador', slug: 'orq' },
        { op: 'create_agent', ref: 'livre', name: 'Livre', slug: 'livre' },
        {
          op: 'create_agent',
          ref: 'bash',
          name: 'Bash',
          slug: 'com-bash',
          tools: ['Read', 'Bash'],
        },
        { op: 'create_agent', ref: 'multi', name: 'Multi', slug: 'multi', tools: ['MultiEdit'] },
        {
          op: 'create_agent',
          ref: 'grava',
          name: 'Grava',
          slug: 'grava',
          tools: ['Read', 'Write'],
        },
        { op: 'delegate', from: '$orq', to: '$livre', step: 1 },
        { op: 'delegate', from: '$orq', to: '$bash', step: 1 },
        { op: 'delegate', from: '$orq', to: '$multi', step: 1 },
        { op: 'delegate', from: '$orq', to: '$grava', step: 1 },
      ]),
    )
    expect(plan.stages[0]?.agents.map((agent) => [agent.slug, agent.edits])).toEqual([
      ['livre', false],
      ['com-bash', false],
      ['multi', true],
      ['grava', false],
    ])
  })
})
