import { describe, expect, it } from 'vitest'
import { DEFAULT_EXPORT_OPTIONS, mergeExportOptions, normalizeExportOptions } from './exportOptions'
import { createTestContext } from './ops/testContext'
import { createWorkspace, setExportOptions } from './workspaceOps'

describe('exportOptions', () => {
  it('traz os padrões do contrato', () => {
    expect(DEFAULT_EXPORT_OPTIONS).toEqual({
      delegationMode: 'central',
      board: true,
      maxDepth: 5,
      sessionTimeoutMinutes: 15,
      allowedCommands: [],
      codexSandboxNetwork: false,
      maxConcurrency: 3,
    })
  })

  it.each([0, 17, 1.5])('recusa maxConcurrency %j', (maxConcurrency) => {
    expect(mergeExportOptions(DEFAULT_EXPORT_OPTIONS, { maxConcurrency }).ok).toBe(false)
  })

  it.each([1, 16])('aceita maxConcurrency %j', (maxConcurrency) => {
    expect(mergeExportOptions(DEFAULT_EXPORT_OPTIONS, { maxConcurrency }).ok).toBe(true)
  })

  it.each([1, 11, 2.5])('recusa maxDepth %j', (maxDepth) => {
    expect(mergeExportOptions(DEFAULT_EXPORT_OPTIONS, { maxDepth }).ok).toBe(false)
  })

  it.each([2, 10])('aceita maxDepth %j', (maxDepth) => {
    expect(mergeExportOptions(DEFAULT_EXPORT_OPTIONS, { maxDepth }).ok).toBe(true)
  })

  it.each([0, 61])('recusa sessionTimeoutMinutes %j', (sessionTimeoutMinutes) => {
    expect(mergeExportOptions(DEFAULT_EXPORT_OPTIONS, { sessionTimeoutMinutes }).ok).toBe(false)
  })

  it.each([
    ['com parêntese', 'npm run (x)'],
    ['com asterisco', 'npm *'],
    ['com quebra de linha', 'npm\ntest'],
    ['vazio', ''],
    ['com 101 caracteres', 'x'.repeat(101)],
  ])('recusa comando liberado %s', (_label, command) => {
    expect(mergeExportOptions(DEFAULT_EXPORT_OPTIONS, { allowedCommands: [command] }).ok).toBe(
      false,
    )
  })

  it('recusa 21 comandos e aceita 20', () => {
    const commands = (count: number) => Array.from({ length: count }, (_, index) => `cmd ${index}`)
    expect(mergeExportOptions(DEFAULT_EXPORT_OPTIONS, { allowedCommands: commands(21) }).ok).toBe(
      false,
    )
    expect(mergeExportOptions(DEFAULT_EXPORT_OPTIONS, { allowedCommands: commands(20) }).ok).toBe(
      true,
    )
  })

  it('o patch parcial mantém o resto e ignora campo indefinido', () => {
    const merged = mergeExportOptions(DEFAULT_EXPORT_OPTIONS, { board: false, maxDepth: undefined })
    expect(merged).toEqual({ ok: true, value: { ...DEFAULT_EXPORT_OPTIONS, board: false } })
  })

  it('normaliza valor ausente, torto ou fora da faixa', () => {
    expect(normalizeExportOptions(undefined)).toEqual(DEFAULT_EXPORT_OPTIONS)
    expect(
      normalizeExportOptions({
        delegationMode: 'x',
        board: 'sim',
        maxDepth: 99,
        sessionTimeoutMinutes: 0,
        allowedCommands: ['ok', 'npm *', 'ok'],
        codexSandboxNetwork: 1,
      }),
    ).toEqual({
      ...DEFAULT_EXPORT_OPTIONS,
      maxDepth: 10,
      sessionTimeoutMinutes: 1,
      allowedCommands: ['ok'],
    })
  })
})

describe('setExportOptions', () => {
  const ctx = createTestContext()
  const created = createWorkspace('Time', ctx)
  if (!created.ok) throw new Error('workspace')
  const ws = created.value

  it('nasce com os padrões', () => {
    expect(ws.exportOptions).toEqual(DEFAULT_EXPORT_OPTIONS)
  })

  it('é imutável e devolve Result', () => {
    const result = setExportOptions(ws, { maxDepth: 7, delegationMode: 'sessions' })
    expect(result.ok && result.value.exportOptions).toMatchObject({
      maxDepth: 7,
      delegationMode: 'sessions',
    })
    expect(result.ok && result.value).not.toBe(ws)
    expect(ws.exportOptions.maxDepth).toBe(5)
    expect(ws.exportOptions).not.toBe(DEFAULT_EXPORT_OPTIONS)
  })

  it('recusa valor inválido com o campo no erro', () => {
    const result = setExportOptions(ws, { maxDepth: 1 })
    expect(!result.ok && result.error).toMatchObject({
      code: 'export-options-invalid',
      field: 'maxDepth',
    })
  })
})
