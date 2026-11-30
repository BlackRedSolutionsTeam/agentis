import { z } from 'zod'
import { ProblemError } from './problem'

z.config(z.locales.pt())

function fieldOf(path: readonly PropertyKey[]): string {
  return path.map(String).join('.')
}

export function parseInput<S extends z.ZodType>(schema: S, value: unknown): z.output<S> {
  const parsed = schema.safeParse(value)
  if (parsed.success) return parsed.data
  throw new ProblemError('validation_failed', 'Alguns campos são inválidos.', {
    errors: parsed.error.issues.map((issue) => ({
      field: fieldOf(issue.path),
      code: issue.code,
      message: issue.message,
    })),
  })
}

export function parseJsonText(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    throw new ProblemError('validation_failed', 'O corpo da requisição não é um JSON válido.')
  }
}

export async function readJsonBody(request: Request): Promise<unknown> {
  return parseJsonText(await request.text())
}
