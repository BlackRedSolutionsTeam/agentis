import { z } from 'zod'
import { domainError, type DomainError } from './errors'
import { EXPORT_OPTION_LIMITS } from './limits'
import { err, ok, type Result } from './result'
import type { ExportOptions } from './types'

export const DEFAULT_EXPORT_OPTIONS: ExportOptions = {
  delegationMode: 'central',
  board: true,
  maxDepth: EXPORT_OPTION_LIMITS.maxDepth.default,
  sessionTimeoutMinutes: EXPORT_OPTION_LIMITS.sessionTimeoutMinutes.default,
  allowedCommands: [],
  codexSandboxNetwork: false,
  maxConcurrency: EXPORT_OPTION_LIMITS.maxConcurrency.default,
}

const FORBIDDEN_COMMAND = /[\r\n()*]/

const allowedCommand = z
  .string()
  .min(1)
  .max(EXPORT_OPTION_LIMITS.allowedCommands.maxLength)
  .refine((value) => !FORBIDDEN_COMMAND.test(value), 'Comando com caractere não permitido.')

export const exportOptionsSchema = z.object({
  delegationMode: z.enum(['central', 'sessions']),
  board: z.boolean(),
  maxDepth: z
    .number()
    .int()
    .min(EXPORT_OPTION_LIMITS.maxDepth.min)
    .max(EXPORT_OPTION_LIMITS.maxDepth.max),
  sessionTimeoutMinutes: z
    .number()
    .int()
    .min(EXPORT_OPTION_LIMITS.sessionTimeoutMinutes.min)
    .max(EXPORT_OPTION_LIMITS.sessionTimeoutMinutes.max),
  allowedCommands: z.array(allowedCommand).max(EXPORT_OPTION_LIMITS.allowedCommands.max),
  codexSandboxNetwork: z.boolean(),
  maxConcurrency: z
    .number()
    .int()
    .min(EXPORT_OPTION_LIMITS.maxConcurrency.min)
    .max(EXPORT_OPTION_LIMITS.maxConcurrency.max),
})

export const exportOptionsPatchSchema = exportOptionsSchema.partial()

export type ExportOptionsPatch = z.infer<typeof exportOptionsPatchSchema>

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback
  return Math.min(max, Math.max(min, Math.round(value)))
}

export function normalizeExportOptions(input: unknown): ExportOptions {
  const raw: Record<string, unknown> =
    typeof input === 'object' && input !== null ? (input as Record<string, unknown>) : {}
  const commands = Array.isArray(raw['allowedCommands']) ? raw['allowedCommands'] : []
  const valid = commands
    .filter((item): item is string => allowedCommand.safeParse(item).success)
    .slice(0, EXPORT_OPTION_LIMITS.allowedCommands.max)
  return {
    delegationMode: raw['delegationMode'] === 'sessions' ? 'sessions' : 'central',
    board: typeof raw['board'] === 'boolean' ? raw['board'] : DEFAULT_EXPORT_OPTIONS.board,
    maxDepth: clampInt(
      raw['maxDepth'],
      EXPORT_OPTION_LIMITS.maxDepth.min,
      EXPORT_OPTION_LIMITS.maxDepth.max,
      DEFAULT_EXPORT_OPTIONS.maxDepth,
    ),
    sessionTimeoutMinutes: clampInt(
      raw['sessionTimeoutMinutes'],
      EXPORT_OPTION_LIMITS.sessionTimeoutMinutes.min,
      EXPORT_OPTION_LIMITS.sessionTimeoutMinutes.max,
      DEFAULT_EXPORT_OPTIONS.sessionTimeoutMinutes,
    ),
    allowedCommands: [...new Set(valid)],
    codexSandboxNetwork: raw['codexSandboxNetwork'] === true,
    maxConcurrency: clampInt(
      raw['maxConcurrency'],
      EXPORT_OPTION_LIMITS.maxConcurrency.min,
      EXPORT_OPTION_LIMITS.maxConcurrency.max,
      DEFAULT_EXPORT_OPTIONS.maxConcurrency,
    ),
  }
}

export function mergeExportOptions(
  current: ExportOptions,
  patch: ExportOptionsPatch,
): Result<ExportOptions, DomainError> {
  const defined = Object.fromEntries(
    Object.entries(patch).filter(([, value]) => value !== undefined),
  )
  const merged = { ...current, ...defined }
  const parsed = exportOptionsSchema.safeParse(merged)
  if (parsed.success)
    return ok({ ...parsed.data, allowedCommands: [...parsed.data.allowedCommands] })
  const issue = parsed.error.issues[0]
  const field = typeof issue?.path[0] === 'string' ? issue.path[0] : undefined
  return err(
    domainError(
      'export-options-invalid',
      `Opção de delegação inválida${field === undefined ? '' : ` (${field})`}: ${issue?.message ?? 'valor fora da faixa.'}`,
      field,
    ),
  )
}
