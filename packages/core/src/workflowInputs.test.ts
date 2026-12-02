import { describe, expect, it } from 'vitest'
import { applyOps } from './commands/applyOps'
import { opSchema } from './commands/opSchema'
import { WORKFLOW_INPUT_LIMITS } from './limits'
import { createTestContext } from './ops/testContext'
import type { WorkflowInput, Workspace } from './types'
import { createWorkspace, duplicateWorkspace, setWorkflowInputs } from './workspaceOps'

const ctx = createTestContext()

function empty(): Workspace {
  const created = createWorkspace('Time', ctx)
  if (!created.ok) throw new Error(created.error.message)
  return created.value
}

function input(name: string, patch: Partial<WorkflowInput> = {}): WorkflowInput {
  return { name, description: `Descrição de ${name}.`, required: false, example: '', ...patch }
}

describe('setWorkflowInputs', () => {
  it('o workflow novo começa sem parâmetros e com maxConcurrency 3', () => {
    const ws = empty()
    expect(ws.inputs).toEqual([])
    expect(ws.exportOptions.maxConcurrency).toBe(3)
  })

  it('troca a lista inteira e apara os textos', () => {
    const first = setWorkflowInputs(empty(), [input('pr'), input('foco')], ctx)
    if (!first.ok) throw new Error(first.error.message)
    const next = setWorkflowInputs(
      first.value,
      [{ name: 'tema', description: '  Assunto.  ', required: true, example: ' vendas ' }],
      ctx,
    )
    expect(next.ok && next.value.inputs).toEqual([
      { name: 'tema', description: 'Assunto.', required: true, example: 'vendas' },
    ])
  })

  it.each([
    ['nome com maiúscula', [input('Pr')], 'Parâmetro "Pr": o nome usa só letras minúsculas'],
    ['nome começando com número', [input('1pr')], 'o nome usa só letras minúsculas'],
    ['nome vazio', [input('')], 'Parâmetro 1: o nome'],
    ['nome com 41 caracteres', [input(`a${'b'.repeat(40)}`)], 'até 40 caracteres'],
    [
      'descrição longa',
      [input('pr', { description: 'x'.repeat(WORKFLOW_INPUT_LIMITS.description + 1) })],
      'a descrição aceita no máximo 300',
    ],
    [
      'exemplo longo',
      [input('pr', { example: 'x'.repeat(WORKFLOW_INPUT_LIMITS.example + 1) })],
      'o exemplo aceita no máximo 200',
    ],
    ['nome repetido', [input('pr'), input('pr')], 'O parâmetro "pr" aparece mais de uma vez.'],
    [
      'mais de 20',
      Array.from({ length: 21 }, (_, index) => input(`p${index}`)),
      'no máximo 20 parâmetros',
    ],
  ])('recusa %s com inputs-invalid', (_label, inputs, message) => {
    const result = setWorkflowInputs(empty(), inputs, ctx)
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.error.code).toBe('inputs-invalid')
    expect(result.error.message).toContain(message)
  })

  it('a cópia do workflow leva os parâmetros e as opções', () => {
    const withInputs = setWorkflowInputs(empty(), [input('pr')], ctx)
    if (!withInputs.ok) throw new Error(withInputs.error.message)
    const copy = duplicateWorkspace(withInputs.value, 'Cópia', ctx)
    expect(copy.ok && copy.value.inputs).toEqual([input('pr')])
    expect(copy.ok && copy.value.inputs).not.toBe(withInputs.value.inputs)
  })
})

describe('update_workflow com inputs e maxConcurrency', () => {
  function run(set: unknown) {
    return applyOps(empty(), [opSchema.parse({ op: 'update_workflow', set })])
  }

  it('grava inputs e maxConcurrency', () => {
    const result = run({
      inputs: [{ name: 'pr', description: 'Número.', required: true, example: '1' }],
      exportOptions: { maxConcurrency: 6 },
    })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.value.workspace.inputs).toEqual([
      { name: 'pr', description: 'Número.', required: true, example: '1' },
    ])
    expect(result.value.workspace.exportOptions.maxConcurrency).toBe(6)
  })

  it('lista vazia limpa os parâmetros', () => {
    const first = run({ inputs: [input('pr')] })
    if (!first.ok) throw new Error('falhou')
    const cleared = applyOps(first.value.workspace, [
      opSchema.parse({ op: 'update_workflow', set: { inputs: [] } }),
    ])
    expect(cleared.ok && cleared.value.workspace.inputs).toEqual([])
  })

  it('recusa nome repetido com inputs-invalid', () => {
    const result = run({ inputs: [input('pr'), input('pr')] })
    expect(result.ok).toBe(false)
    if (result.ok) return
    expect(result.error.code).toBe('inputs-invalid')
  })

  it('o schema recusa nome fora do padrão e maxConcurrency fora da faixa', () => {
    expect(
      opSchema.safeParse({ op: 'update_workflow', set: { inputs: [input('Pr')] } }).success,
    ).toBe(false)
    expect(
      opSchema.safeParse({ op: 'update_workflow', set: { exportOptions: { maxConcurrency: 17 } } })
        .success,
    ).toBe(false)
  })
})
