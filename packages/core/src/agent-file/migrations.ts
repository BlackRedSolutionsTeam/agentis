import { EXPORT_OPTION_LIMITS } from '../limits'

export type Envelope = Record<string, unknown>
export type Migration = (input: Envelope) => Envelope
export type MigrationTable = Readonly<Record<number, Migration>>

export const migrations: MigrationTable = {
  1: (envelope) => {
    const workspace = envelope['workspace']
    if (typeof workspace !== 'object' || workspace === null || Array.isArray(workspace)) {
      return envelope
    }
    return { ...envelope, workspace: { ...workspace, delegations: [] } }
  },
  2: (envelope) => {
    const workspace = envelope['workspace']
    if (typeof workspace !== 'object' || workspace === null || Array.isArray(workspace)) {
      return envelope
    }
    return {
      ...envelope,
      workspace: {
        ...workspace,
        exportOptions: {
          delegationMode: 'central',
          board: true,
          maxDepth: EXPORT_OPTION_LIMITS.maxDepth.default,
          sessionTimeoutMinutes: EXPORT_OPTION_LIMITS.sessionTimeoutMinutes.default,
          allowedCommands: [],
          codexSandboxNetwork: false,
        },
      },
    }
  },
  3: (envelope) => envelope,
  4: (envelope) => {
    const workspace = envelope['workspace']
    if (!isRecord(workspace)) return envelope
    const exportOptions = workspace['exportOptions']
    return {
      ...envelope,
      workspace: {
        ...workspace,
        inputs: [],
        exportOptions: isRecord(exportOptions)
          ? { ...exportOptions, maxConcurrency: EXPORT_OPTION_LIMITS.maxConcurrency.default }
          : exportOptions,
      },
    }
  },
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export class MigrationError extends Error {
  readonly from: number
  readonly to: number

  constructor(from: number, to: number, cause: unknown) {
    super(cause instanceof Error ? cause.message : String(cause))
    this.name = 'MigrationError'
    this.from = from
    this.to = to
  }
}

export function lowestVersion(table: MigrationTable, current: number): number {
  const keys = Object.keys(table).map(Number)
  return Math.min(current, ...keys)
}

export function migrateEnvelope(
  input: Envelope,
  from: number,
  to: number,
  table: MigrationTable,
): Envelope {
  let envelope = input
  for (let version = from; version < to; version += 1) {
    const step = table[version]
    if (step === undefined) {
      throw new MigrationError(version, version + 1, new Error('migração inexistente'))
    }
    try {
      envelope = { ...step(envelope), version: version + 1 }
    } catch (cause) {
      throw new MigrationError(version, version + 1, cause)
    }
  }
  return envelope
}
