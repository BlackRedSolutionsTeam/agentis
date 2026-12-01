import { AGENT_FILE_FORMAT, CURRENT_AGENT_FILE_VERSION, LIMITS } from '../limits'
import type { Workspace } from '../types'
import { checkIntegrity } from './checkIntegrity'
import type { AgentFileError } from './errors'
import { agentFileError, describeZodIssue } from './errorMessages'
import {
  lowestVersion,
  migrateEnvelope,
  migrations,
  MigrationError,
  type Envelope,
  type MigrationTable,
} from './migrations'
import { agentFileV3 } from './schemaV3'

export type ParseResult =
  | { ok: true; workspace: Workspace; migratedFrom?: number }
  | { ok: false; errors: AgentFileError[] }

export interface ParseOptions {
  migrations?: MigrationTable
  currentVersion?: number
}

function fail(...errors: AgentFileError[]): ParseResult {
  return { ok: false, errors }
}

function utf8Length(text: string): number {
  return new TextEncoder().encode(text).length
}

function isEnvelope(value: unknown): value is Envelope {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function describeParseFailure(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause)
}

function toMegabytes(bytes: number): string {
  return (bytes / 1024 / 1024).toFixed(1)
}

function stripBom(text: string): string {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text
}

function validateEnvelope(data: Envelope): ParseResult {
  const parsed = agentFileV3.safeParse(data)
  if (!parsed.success) {
    return fail(...parsed.error.issues.map((issue) => describeZodIssue(issue, data)))
  }
  const workspace: Workspace = parsed.data.workspace
  const integrity = checkIntegrity(workspace)
  return integrity.length > 0 ? fail(...integrity) : { ok: true, workspace }
}

export function parseAgentFile(
  text: string,
  byteLength: number = utf8Length(text),
  options: ParseOptions = {},
): ParseResult {
  const table = options.migrations ?? migrations
  const current = options.currentVersion ?? CURRENT_AGENT_FILE_VERSION

  if (byteLength > LIMITS.agentFileBytes) {
    return fail(agentFileError('arquivo-grande', { mb: toMegabytes(byteLength) }))
  }

  let data: unknown
  try {
    data = JSON.parse(stripBom(text))
  } catch (cause) {
    return fail(agentFileError('json-invalido', { detalhe: describeParseFailure(cause) }))
  }

  if (!isEnvelope(data) || data.format !== AGENT_FILE_FORMAT) {
    return fail(agentFileError('formato-desconhecido'))
  }

  const version = data.version
  if (
    typeof version !== 'number' ||
    !Number.isInteger(version) ||
    version < lowestVersion(table, current)
  ) {
    return fail(agentFileError('versao-invalida'))
  }
  if (version > current) {
    return fail(agentFileError('versao-futura', { versao: version, atual: current }))
  }

  if (version === current) return validateEnvelope(data)

  try {
    const result = validateEnvelope(migrateEnvelope(data, version, current, table))
    return result.ok ? { ...result, migratedFrom: version } : result
  } catch (cause) {
    if (cause instanceof MigrationError) {
      return fail(
        agentFileError('migracao-falhou', {
          de: cause.from,
          para: cause.to,
          detalhe: cause.message,
        }),
      )
    }
    throw cause
  }
}
