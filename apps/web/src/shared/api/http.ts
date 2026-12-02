import { z } from 'zod'

export type ApiErrorCode =
  | 'network'
  | 'unauthorized'
  | 'not_found'
  | 'revision_conflict'
  | 'workflow_limit'
  | 'storage_quota'
  | 'token_limit'
  | 'project_name_taken'
  | 'project_limit'
  | 'workflow_linked'
  | 'already_imported'
  | 'own_listing'
  | 'listing_empty'
  | 'document_too_large'
  | 'validation_failed'
  | 'invalid_document'
  | 'document_id_mismatch'
  | 'rate_limited'
  | 'internal'
  | 'bad_response'
  | 'unknown'

export interface FieldProblem {
  field: string
  code: string
  message: string
}

export interface ApiErrorInit {
  status: number
  code: ApiErrorCode
  message: string
  requestId?: string
  errors?: FieldProblem[]
  current?: unknown
  retryAfterSeconds?: number
  workflowId?: string
}

export class ApiError extends Error {
  readonly status: number
  readonly code: ApiErrorCode
  readonly requestId: string | null
  readonly errors: FieldProblem[]
  readonly current: unknown
  readonly retryAfterSeconds: number | null
  readonly workflowId: string | null

  constructor(init: ApiErrorInit) {
    super(init.message)
    this.name = 'ApiError'
    this.status = init.status
    this.code = init.code
    this.requestId = init.requestId ?? null
    this.errors = init.errors ?? []
    this.current = init.current
    this.retryAfterSeconds = init.retryAfterSeconds ?? null
    this.workflowId = init.workflowId ?? null
  }
}

const problemSchema = z.object({
  title: z.string().optional(),
  detail: z.string().optional(),
  code: z.string().optional(),
  requestId: z.string().optional(),
  errors: z
    .array(z.object({ field: z.string(), code: z.string(), message: z.string() }))
    .optional(),
  current: z.unknown().optional(),
  workflowId: z.string().optional(),
})

const KNOWN_CODES: readonly ApiErrorCode[] = [
  'unauthorized',
  'not_found',
  'revision_conflict',
  'workflow_limit',
  'storage_quota',
  'token_limit',
  'project_name_taken',
  'project_limit',
  'workflow_linked',
  'already_imported',
  'own_listing',
  'listing_empty',
  'document_too_large',
  'validation_failed',
  'invalid_document',
  'document_id_mismatch',
  'rate_limited',
  'internal',
]

const FALLBACK_MESSAGE: Record<number, string> = {
  401: 'Sua sessão expirou. Entre de novo.',
  404: 'Não encontrado.',
  409: 'O servidor recusou a alteração por conflito.',
  413: 'O arquivo é grande demais.',
  422: 'Os dados enviados não são válidos.',
  429: 'Muitas tentativas. Aguarde um pouco.',
}

function codeOf(raw: string | undefined, status: number): ApiErrorCode {
  const known = KNOWN_CODES.find((code) => code === raw)
  if (known !== undefined) return known
  if (status === 401) return 'unauthorized'
  if (status === 404) return 'not_found'
  if (status === 429) return 'rate_limited'
  return status >= 500 ? 'internal' : 'unknown'
}

function retryAfter(response: Response): number | undefined {
  const raw = response.headers.get('Retry-After')
  if (raw === null) return undefined
  const seconds = Number(raw)
  return Number.isFinite(seconds) && seconds >= 0 ? Math.ceil(seconds) : undefined
}

export async function toApiError(response: Response): Promise<ApiError> {
  let parsed: z.infer<typeof problemSchema> = {}
  try {
    const body: unknown = await response.json()
    const result = problemSchema.safeParse(body)
    if (result.success) parsed = result.data
  } catch {
    parsed = {}
  }
  const code = codeOf(parsed.code, response.status)
  const message =
    parsed.detail ??
    parsed.title ??
    FALLBACK_MESSAGE[response.status] ??
    'O servidor não conseguiu concluir o pedido.'
  const seconds = retryAfter(response)
  return new ApiError({
    status: response.status,
    code,
    message,
    ...(parsed.requestId === undefined ? {} : { requestId: parsed.requestId }),
    ...(parsed.errors === undefined ? {} : { errors: parsed.errors }),
    ...(parsed.current === undefined ? {} : { current: parsed.current }),
    ...(seconds === undefined ? {} : { retryAfterSeconds: seconds }),
    ...(parsed.workflowId === undefined ? {} : { workflowId: parsed.workflowId }),
  })
}

export function networkError(cause: unknown): ApiError {
  const error = new ApiError({
    status: 0,
    code: 'network',
    message: 'Sem conexão com o servidor.',
  })
  error.cause = cause
  return error
}

const CLIENT_ID = crypto.randomUUID()

export function getClientId(): string {
  return CLIENT_ID
}

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
  json?: unknown
  text?: string
  signal?: AbortSignal
  keepalive?: boolean
  withClientId?: boolean
}

export async function apiRequest(path: string, options: RequestOptions = {}): Promise<Response> {
  const headers: Record<string, string> = { Accept: 'application/json' }
  let body: string | undefined
  if (options.json !== undefined) {
    headers['Content-Type'] = 'application/json'
    body = JSON.stringify(options.json)
  } else if (options.text !== undefined) {
    headers['Content-Type'] = 'application/json'
    body = options.text
  }
  if (options.withClientId === true) headers['X-Agentis-Client'] = CLIENT_ID
  const init: RequestInit = {
    method: options.method ?? 'GET',
    headers,
    credentials: 'same-origin',
    ...(body === undefined ? {} : { body }),
    ...(options.signal === undefined ? {} : { signal: options.signal }),
    ...(options.keepalive === true ? { keepalive: true } : {}),
  }
  let response: Response
  try {
    response = await fetch(path, init)
  } catch (cause) {
    if (cause instanceof DOMException && cause.name === 'AbortError') throw cause
    throw networkError(cause)
  }
  if (!response.ok) throw await toApiError(response)
  return response
}

export async function apiJson<T>(
  path: string,
  schema: z.ZodType<T>,
  options: RequestOptions = {},
): Promise<T> {
  const response = await apiRequest(path, options)
  let body: unknown
  try {
    body = await response.json()
  } catch (cause) {
    const failure = new ApiError({
      status: response.status,
      code: 'bad_response',
      message: 'Resposta inesperada do servidor.',
    })
    failure.cause = cause
    throw failure
  }
  const parsed = schema.safeParse(body)
  if (!parsed.success) {
    throw new ApiError({
      status: response.status,
      code: 'bad_response',
      message: 'O servidor respondeu em um formato que o app não entende.',
    })
  }
  return parsed.data
}

export function isApiError(value: unknown, code?: ApiErrorCode): value is ApiError {
  return value instanceof ApiError && (code === undefined || value.code === code)
}

export function errorMessage(cause: unknown, fallback = 'Algo deu errado. Tente de novo.'): string {
  if (cause instanceof ApiError) return cause.message
  return cause instanceof Error && cause.message !== '' ? cause.message : fallback
}
