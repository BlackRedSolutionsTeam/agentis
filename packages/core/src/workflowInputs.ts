import { z } from 'zod'
import { domainError, type DomainError } from './errors'
import { WORKFLOW_INPUT_LIMITS, WORKFLOW_INPUT_NAME_PATTERN } from './limits'
import { err, ok, type Result } from './result'
import type { WorkflowInput } from './types'

export const workflowInputSchema = z.object({
  name: z
    .string()
    .regex(WORKFLOW_INPUT_NAME_PATTERN)
    .describe(
      'Parameter name: lowercase letters, digits and hyphens, starting with a letter, up to 40 characters. Used as --name=value.',
    ),
  description: z
    .string()
    .max(WORKFLOW_INPUT_LIMITS.description)
    .describe('What the parameter means, up to 300 characters.'),
  required: z.boolean().describe('Whether the orchestrator must ask the user when it is missing.'),
  example: z
    .string()
    .max(WORKFLOW_INPUT_LIMITS.example)
    .describe('Example value shown in the usage line, up to 200 characters. May be empty.'),
})

function duplicatedNames(inputs: readonly { name: string }[]): string[] {
  const seen = new Set<string>()
  const duplicated: string[] = []
  for (const input of inputs) {
    const key = input.name.toLowerCase()
    if (seen.has(key) && !duplicated.includes(input.name)) duplicated.push(input.name)
    seen.add(key)
  }
  return duplicated
}

export const workflowInputsSchema = z
  .array(workflowInputSchema)
  .max(WORKFLOW_INPUT_LIMITS.max)
  .superRefine((inputs, ctx) => {
    for (const name of duplicatedNames(inputs)) {
      const index = inputs.findIndex((input) => input.name.toLowerCase() === name.toLowerCase())
      ctx.addIssue({
        code: 'custom',
        message: `Parâmetro "${name}" repetido.`,
        path: [index, 'name'],
      })
    }
  })

function inputError(message: string, field = 'inputs'): Result<never, DomainError> {
  return err(domainError('inputs-invalid', message, field))
}

function describeInput(input: { name: string }, index: number): string {
  return input.name.length === 0 ? `Parâmetro ${index + 1}` : `Parâmetro "${input.name}"`
}

export function normalizeWorkflowInputs(
  inputs: readonly WorkflowInput[],
): Result<WorkflowInput[], DomainError> {
  if (inputs.length > WORKFLOW_INPUT_LIMITS.max) {
    return inputError(`O workflow aceita no máximo ${WORKFLOW_INPUT_LIMITS.max} parâmetros.`)
  }
  const normalized: WorkflowInput[] = []
  for (const [index, input] of inputs.entries()) {
    const name = input.name.trim()
    const label = describeInput({ name }, index)
    if (!WORKFLOW_INPUT_NAME_PATTERN.test(name)) {
      return inputError(
        `${label}: o nome usa só letras minúsculas, números e hífen, começa com letra e tem até ${WORKFLOW_INPUT_LIMITS.name} caracteres.`,
      )
    }
    const description = input.description.trim()
    if (description.length > WORKFLOW_INPUT_LIMITS.description) {
      return inputError(
        `${label}: a descrição aceita no máximo ${WORKFLOW_INPUT_LIMITS.description} caracteres.`,
      )
    }
    const example = input.example.trim()
    if (example.length > WORKFLOW_INPUT_LIMITS.example) {
      return inputError(
        `${label}: o exemplo aceita no máximo ${WORKFLOW_INPUT_LIMITS.example} caracteres.`,
      )
    }
    normalized.push({ name, description, required: input.required, example })
  }
  const [duplicated] = duplicatedNames(normalized)
  if (duplicated !== undefined) {
    return inputError(`O parâmetro "${duplicated}" aparece mais de uma vez.`)
  }
  return ok(normalized)
}
