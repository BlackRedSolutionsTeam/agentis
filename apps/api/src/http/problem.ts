import type { Context } from 'hono'
import type { ContentfulStatusCode } from 'hono/utils/http-status'
import type { FieldProblem, Problem, ProblemCode, RevisionHead } from '../contract'

const TITLES: Record<ProblemCode, string> = {
  unauthorized: 'Não autenticado',
  forbidden_origin: 'Origem não permitida',
  insufficient_scope: 'Permissão insuficiente',
  not_found: 'Não encontrado',
  revision_conflict: 'Conflito de revisão',
  workflow_limit: 'Limite de workflows atingido',
  storage_quota: 'Cota de armazenamento esgotada',
  token_limit: 'Limite de tokens atingido',
  project_name_taken: 'Nome de projeto já usado',
  project_limit: 'Limite de projetos atingido',
  workflow_linked: 'Cópia vinculada à comunidade',
  already_imported: 'Workflow já importado',
  own_listing: 'Workflow próprio',
  listing_empty: 'Workflow sem agentes',
  document_too_large: 'Documento grande demais',
  unsupported_media_type: 'Tipo de conteúdo não aceito',
  validation_failed: 'Dados inválidos',
  invalid_document: 'Documento inválido',
  document_id_mismatch: 'O id do documento não confere',
  rate_limited: 'Muitas requisições',
  internal: 'Erro interno',
}

const STATUS: Record<ProblemCode, ContentfulStatusCode> = {
  unauthorized: 401,
  forbidden_origin: 403,
  insufficient_scope: 403,
  not_found: 404,
  revision_conflict: 409,
  workflow_limit: 409,
  storage_quota: 413,
  token_limit: 409,
  project_name_taken: 409,
  project_limit: 409,
  workflow_linked: 409,
  already_imported: 409,
  own_listing: 409,
  listing_empty: 422,
  document_too_large: 413,
  unsupported_media_type: 415,
  validation_failed: 422,
  invalid_document: 422,
  document_id_mismatch: 422,
  rate_limited: 429,
  internal: 500,
}

export interface ProblemOptions {
  errors?: FieldProblem[]
  current?: RevisionHead
  workflowId?: string
  headers?: Record<string, string>
}

export class ProblemError extends Error {
  readonly code: ProblemCode
  readonly detail: string
  readonly options: ProblemOptions

  constructor(code: ProblemCode, detail: string, options: ProblemOptions = {}) {
    super(detail)
    this.name = 'ProblemError'
    this.code = code
    this.detail = detail
    this.options = options
  }

  get status(): ContentfulStatusCode {
    return STATUS[this.code]
  }
}

export const notFound = (detail = 'Recurso não encontrado.'): ProblemError =>
  new ProblemError('not_found', detail)

export function toProblem(error: ProblemError, requestId: string): Problem {
  return {
    type: `urn:agentis:problem:${error.code}`,
    title: TITLES[error.code],
    status: error.status,
    detail: error.detail,
    code: error.code,
    requestId,
    ...(error.options.errors === undefined ? {} : { errors: error.options.errors }),
    ...(error.options.current === undefined ? {} : { current: error.options.current }),
    ...(error.options.workflowId === undefined ? {} : { workflowId: error.options.workflowId }),
  }
}

export function requestIdOf(context: Context): string {
  const value: unknown = context.get('requestId')
  return typeof value === 'string' ? value : 'unknown'
}

export function problemResponse(context: Context, error: ProblemError): Response {
  return new Response(JSON.stringify(toProblem(error, requestIdOf(context))), {
    status: error.status,
    headers: {
      'content-type': 'application/problem+json',
      'x-request-id': requestIdOf(context),
      ...error.options.headers,
    },
  })
}
