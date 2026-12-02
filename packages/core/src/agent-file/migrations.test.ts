import { describe, expect, it } from 'vitest'
import {
  lowestVersion,
  migrateEnvelope,
  MigrationError,
  migrations,
  type MigrationTable,
} from './migrations'
import { parseAgentFile } from './parseAgentFile'
import completo from './fixtures/v1-completo.agent?raw'
import v2completo from './fixtures/v2-completo.agent?raw'
import v3completo from './fixtures/v3-completo.agent?raw'
import v4completo from './fixtures/v4-completo.agent?raw'
import v5completo from './fixtures/v5-completo.agent?raw'

interface Envelope {
  version: number
  workspace: Record<string, unknown>
  [key: string]: unknown
}

function asV0(): string {
  const envelope = JSON.parse(completo) as Envelope
  const { name, ...rest } = envelope.workspace
  return JSON.stringify({
    ...envelope,
    version: 0,
    workspace: { ...rest, title: name },
  })
}

const v0ToV1: MigrationTable = {
  0: (input) => {
    const workspace = input.workspace as Record<string, unknown>
    const { title, ...rest } = workspace
    return { ...input, workspace: { ...rest, name: title } }
  },
}

const v0ToCurrent: MigrationTable = { ...migrations, ...v0ToV1 }

describe('migrateEnvelope', () => {
  it('aplica a cadeia de v0 até a atual e sobe a versão a cada passo', () => {
    const migrated = migrateEnvelope(JSON.parse(asV0()) as Envelope, 0, 1, v0ToV1)
    expect(migrated.version).toBe(1)
    expect((migrated.workspace as { name: string }).name).toBe('Meu time')
  })

  it('encadeia vários passos', () => {
    const table: MigrationTable = {
      1: (input) => ({ ...input, trail: 'a' }),
      2: (input) => ({ ...input, trail: `${String(input.trail)}b` }),
    }
    const result = migrateEnvelope({ version: 1 }, 1, 3, table)
    expect(result).toMatchObject({ version: 3, trail: 'ab' })
  })

  it('falha com MigrationError quando falta o passo ou o passo lança', () => {
    expect(() => migrateEnvelope({}, 0, 1, {})).toThrow(MigrationError)
    const broken: MigrationTable = {
      0: () => {
        throw new Error('quebrou')
      },
    }
    expect(() => migrateEnvelope({}, 0, 1, broken)).toThrow('quebrou')
  })
})

describe('migração v1 para v2', () => {
  it('acrescenta delegations vazio sem alterar o resto', () => {
    const v1 = JSON.parse(completo) as Envelope
    const migrated = migrateEnvelope(v1, 1, 2, migrations)
    expect(migrated.version).toBe(2)
    expect(migrated.workspace).toEqual({ ...v1.workspace, delegations: [] })
  })

  it('deixa passar um workspace inválido para o schema acusar', () => {
    const migrated = migrateEnvelope({ workspace: 'x' }, 1, 2, migrations)
    expect(migrated.workspace).toBe('x')
    const result = parseAgentFile(
      JSON.stringify({ format: 'agentis.agent', version: 1, workspace: 'x' }),
    )
    expect(!result.ok && result.errors.map((error) => error.message)).toContain(
      'workspace: tipo de valor inválido.',
    )
  })

  it('o arquivo v1 congelado chega à v2 sem perda', () => {
    const result = parseAgentFile(completo)
    expect(result.ok && result.migratedFrom).toBe(1)
    expect(result.ok && result.workspace.links).toHaveLength(3)
    expect(result.ok && result.workspace.delegations).toEqual([])
  })
})

describe('migração v2 para v3', () => {
  const defaults = {
    delegationMode: 'central',
    board: true,
    maxDepth: 5,
    sessionTimeoutMinutes: 15,
    allowedCommands: [],
    codexSandboxNetwork: false,
  }

  it('acrescenta as opções de delegação padrão sem alterar o resto', () => {
    const v2 = JSON.parse(v2completo) as Envelope
    const migrated = migrateEnvelope(v2, 2, 3, migrations)
    expect(migrated.version).toBe(3)
    expect(migrated.workspace).toEqual({ ...v2.workspace, exportOptions: defaults })
  })

  it('a v2 congelada chega à v3 sem perda', () => {
    const v2 = parseAgentFile(v2completo)
    const v3 = parseAgentFile(v3completo)
    expect(v2.ok && v2.migratedFrom).toBe(2)
    expect(v2.ok && v2.workspace.agents).toEqual(v3.ok && v3.workspace.agents)
    expect(v2.ok && v2.workspace.exportOptions).toEqual({ ...defaults, maxConcurrency: 3 })
  })

  it('deixa passar um workspace inválido para o schema acusar', () => {
    expect(migrateEnvelope({ workspace: 'x' }, 2, 3, migrations).workspace).toBe('x')
  })
})

describe('migração v3 para v4', () => {
  it('mantém o workspace e só sobe a versão', () => {
    const v3 = JSON.parse(v3completo) as Envelope
    const migrated = migrateEnvelope(v3, 3, 4, migrations)
    expect(migrated.version).toBe(4)
    expect(migrated.workspace).toEqual(v3.workspace)
  })

  it('a v3 congelada chega à v4 sem perda e sem etapa nas delegações', () => {
    const v3 = parseAgentFile(v3completo)
    expect(v3.ok && v3.migratedFrom).toBe(3)
    expect(v3.ok && v3.workspace.delegations.every((item) => item.step === undefined)).toBe(true)
    expect(v3.ok && v3.workspace.delegations).toHaveLength(5)
  })
})

describe('migração v4 para v5', () => {
  it('acrescenta inputs vazio e maxConcurrency padrão sem alterar o resto', () => {
    const v4 = JSON.parse(v4completo) as Envelope
    const migrated = migrateEnvelope(v4, 4, 5, migrations)
    expect(migrated.version).toBe(5)
    expect(migrated.workspace).toEqual({
      ...v4.workspace,
      inputs: [],
      exportOptions: { ...(v4.workspace.exportOptions as object), maxConcurrency: 3 },
    })
  })

  it('a v4 congelada chega à v5 sem perda', () => {
    const v4 = parseAgentFile(v4completo)
    const v5 = parseAgentFile(v5completo)
    if (!v4.ok || !v5.ok) throw new Error('fixtures inválidas')
    expect(v4.migratedFrom).toBe(4)
    expect(v4.workspace).toEqual({
      ...v5.workspace,
      inputs: [],
      exportOptions: { ...v5.workspace.exportOptions, maxConcurrency: 3 },
    })
  })

  it('deixa passar um workspace inválido para o schema acusar', () => {
    expect(migrateEnvelope({ workspace: 'x' }, 4, 5, migrations).workspace).toBe('x')
  })
})

describe('parseAgentFile com migração', () => {
  it('migra uma v0 fictícia sem perder dados e informa a versão de origem', () => {
    const result = parseAgentFile(asV0(), undefined, { migrations: v0ToCurrent })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.migratedFrom).toBe(0)
    const original = parseAgentFile(completo)
    expect(original.ok && result.workspace).toEqual(original.ok && original.workspace)
  })

  it('sem a migração registrada a v0 é inválida', () => {
    expect(parseAgentFile(asV0())).toMatchObject({
      ok: false,
      errors: [{ code: 'versao-invalida' }],
    })
  })

  it('converte exceção da migração em erro legível', () => {
    const table: MigrationTable = {
      0: () => {
        throw new Error('campo sumiu')
      },
    }
    const result = parseAgentFile(asV0(), undefined, { migrations: table })
    expect(result).toMatchObject({ ok: false, errors: [{ code: 'migracao-falhou' }] })
    expect(!result.ok && result.errors[0]?.message).toBe(
      'Não foi possível atualizar o arquivo da versão 0 para a 1: campo sumiu.',
    )
  })

  it('valida o resultado da migração contra o schema atual', () => {
    const table: MigrationTable = { 0: (input) => input }
    const result = parseAgentFile(asV0(), undefined, { migrations: table })
    expect(result.ok).toBe(false)
  })

  it('calcula a menor versão aceita', () => {
    expect(lowestVersion({}, 2)).toBe(2)
    expect(lowestVersion(v0ToV1, 2)).toBe(0)
    expect(lowestVersion(migrations, 2)).toBe(1)
  })
})
