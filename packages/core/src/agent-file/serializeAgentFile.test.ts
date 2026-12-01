import { describe, expect, it } from 'vitest'
import type { Workspace } from '../types'
import { parseAgentFile } from './parseAgentFile'
import { serializeAgentFile } from './serializeAgentFile'
import v1completo from './fixtures/v1-completo.agent?raw'
import v2completo from './fixtures/v2-completo.agent?raw'
import completo from './fixtures/v3-completo.agent?raw'
import minimo from './fixtures/v3-minimo.agent?raw'

const options = {
  app: { name: 'Agentis', version: '0.1.0' },
  savedAt: '2026-11-30T12:00:00.000Z',
}

function workspaceOf(text: string): Workspace {
  const result = parseAgentFile(text)
  if (!result.ok) throw new Error('fixture inválida')
  return result.workspace
}

describe('serializeAgentFile', () => {
  it.each([
    ['completo', completo],
    ['mínimo', minimo],
  ])('reproduz o arquivo %s byte a byte', (_name, fixture) => {
    expect(serializeAgentFile(workspaceOf(fixture), options)).toBe(fixture)
  })

  it('faz ida e volta sem perda', () => {
    const original = workspaceOf(completo)
    const text = serializeAgentFile(original, { ...options, savedAt: '2027-01-01T00:00:00.000Z' })
    const result = parseAgentFile(text)
    expect(result.ok && result.workspace).toEqual(original)
  })

  it('usa UTF-8 com quebra de linha no fim e o envelope na ordem esperada', () => {
    const text = serializeAgentFile(workspaceOf(minimo), options)
    expect(text.endsWith('}\n')).toBe(true)
    expect(Object.keys(JSON.parse(text) as object)).toEqual([
      'format',
      'version',
      'savedAt',
      'app',
      'workspace',
    ])
  })

  it('grava delegations e exportOptions entre links e viewport', () => {
    const keys = Object.keys(
      (JSON.parse(serializeAgentFile(workspaceOf(completo), options)) as { workspace: object })
        .workspace,
    )
    expect(keys.indexOf('delegations')).toBe(keys.indexOf('links') + 1)
    expect(keys.indexOf('exportOptions')).toBe(keys.indexOf('delegations') + 1)
    expect(keys.indexOf('viewport')).toBe(keys.indexOf('exportOptions') + 1)
  })

  it('grava as chaves de exportOptions na ordem', () => {
    const json = JSON.parse(serializeAgentFile(workspaceOf(completo), options)) as {
      workspace: { exportOptions: object }
    }
    expect(Object.keys(json.workspace.exportOptions)).toEqual([
      'delegationMode',
      'board',
      'maxDepth',
      'sessionTimeoutMinutes',
      'allowedCommands',
      'codexSandboxNetwork',
    ])
  })

  it('regrava um arquivo v1 já na versão 3', () => {
    const text = serializeAgentFile(workspaceOf(v1completo), options)
    expect(JSON.parse(text)).toMatchObject({
      version: 3,
      workspace: { delegations: [], exportOptions: { delegationMode: 'central', board: true } },
    })
  })

  it('regrava um arquivo v2 já na versão 3', () => {
    const text = serializeAgentFile(workspaceOf(v2completo), options)
    expect(JSON.parse(text)).toMatchObject({ version: 3 })
  })

  it('mantém acentos como texto, sem escapar', () => {
    expect(serializeAgentFile(workspaceOf(completo), options)).toContain('Revisor de Código')
  })
})
