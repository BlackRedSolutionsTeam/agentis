import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError, apiJson, errorMessage, getClientId, isApiError } from './http'
import { z } from 'zod'
import { asConflict, listQuery, RevisionConflictError, workflowsApi } from './workflowsApi'
import { workflowSummarySchema } from './contract'

function problem(
  status: number,
  body: Record<string, unknown>,
  headers: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/problem+json', ...headers },
  })
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

function stubFetch(handler: (url: string, init: RequestInit) => Response | Promise<Response>) {
  const fetchMock = vi.fn((url: string, init: RequestInit) => Promise.resolve(handler(url, init)))
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

afterEach(() => {
  vi.unstubAllGlobals()
})

const SUMMARY = {
  id: 'w1',
  name: 'Fluxo',
  description: '',
  agentCount: 1,
  skillCount: 2,
  linkCount: 2,
  delegationCount: 0,
  revision: 3,
  createdAt: '2026-11-30T12:00:00.000Z',
  updatedAt: '2026-11-30T12:00:00.000Z',
  lastEditSource: 'web',
  thumbnail: null,
}

describe('erros da API', () => {
  it('converte problem+json em ApiError com código e erros de campo', async () => {
    stubFetch(() =>
      problem(422, {
        code: 'invalid_agent_file',
        detail: 'Arquivo inválido.',
        requestId: 'r1',
        errors: [{ field: 'workspace', code: 'x', message: 'Falta o nome.' }],
      }),
    )
    const failure = await workflowsApi.importAgentFile('{}').catch((cause: unknown) => cause)
    expect(failure).toBeInstanceOf(ApiError)
    expect(failure).toMatchObject({
      status: 422,
      code: 'invalid_agent_file',
      message: 'Arquivo inválido.',
      requestId: 'r1',
    })
    expect((failure as ApiError).errors).toHaveLength(1)
  })

  it('usa o status quando o corpo não é problem+json', async () => {
    stubFetch(() => new Response('erro', { status: 401 }))
    const failure = await workflowsApi.list().catch((cause: unknown) => cause)
    expect(failure).toMatchObject({
      code: 'unauthorized',
      message: 'Sua sessão expirou. Entre de novo.',
    })
  })

  it('lê o Retry-After no 429', async () => {
    stubFetch(() => problem(429, { code: 'rate_limited' }, { 'Retry-After': '38' }))
    const failure = await workflowsApi.list().catch((cause: unknown) => cause)
    expect(failure).toMatchObject({ code: 'rate_limited', retryAfterSeconds: 38 })
  })

  it('falha de rede vira código network', async () => {
    vi.stubGlobal('fetch', () => Promise.reject(new TypeError('Failed to fetch')))
    const failure = await workflowsApi.list().catch((cause: unknown) => cause)
    expect(isApiError(failure, 'network')).toBe(true)
    expect(errorMessage(failure)).toBe('Sem conexão com o servidor.')
  })

  it('resposta fora do contrato vira bad_response', async () => {
    stubFetch(() => json({ inesperado: true }))
    const failure = await workflowsApi.list().catch((cause: unknown) => cause)
    expect(failure).toMatchObject({ code: 'bad_response' })
    const text = await apiJson('/x', z.object({ a: z.number() })).catch((cause: unknown) => cause)
    expect(text).toBeInstanceOf(ApiError)
  })

  it('errorMessage usa o texto padrão para erros sem mensagem', () => {
    expect(errorMessage(undefined, 'padrão')).toBe('padrão')
    expect(errorMessage(new Error('boom'))).toBe('boom')
  })
})

describe('workflowsApi', () => {
  it('monta a query da listagem', () => {
    expect(listQuery({})).toBe('')
    expect(listQuery({ q: 'a b', sort: 'name', order: 'asc', limit: 10, offset: 20 })).toBe(
      '?q=a+b&sort=name&order=asc&limit=10&offset=20',
    )
  })

  it('save envia revision, documento e o cabeçalho da aba', async () => {
    const fetchMock = stubFetch(() => json({ revision: 4, updatedAt: '2026-11-30T12:00:00.000Z' }))
    const result = await workflowsApi.save('w 1', 3, { id: 'w 1' })
    expect(result.revision).toBe(4)
    const [url, init] = fetchMock.mock.calls[0] ?? []
    expect(url).toBe('/api/workflows/w%201')
    expect(init?.method).toBe('PUT')
    expect(JSON.parse(typeof init?.body === 'string' ? init.body : '')).toEqual({
      revision: 3,
      document: { id: 'w 1' },
    })
    expect((init?.headers as Record<string, string>)['X-Agentis-Client']).toBe(getClientId())
  })

  it('409 vira RevisionConflictError com a revisão atual', async () => {
    stubFetch(() =>
      problem(409, {
        code: 'revision_conflict',
        current: { revision: 7, updatedAt: '2026-11-30T12:00:00.000Z', lastEditSource: 'mcp' },
      }),
    )
    const failure = await workflowsApi.save('w', 3, {}).catch((cause: unknown) => cause)
    expect(failure).toBeInstanceOf(RevisionConflictError)
    expect((failure as RevisionConflictError).current).toMatchObject({
      revision: 7,
      lastEditSource: 'mcp',
    })
  })

  it('409 sem corpo útil ainda vira conflito', () => {
    const conflict = asConflict(
      new ApiError({ status: 409, code: 'revision_conflict', message: 'x' }),
    )
    expect(conflict).toBeInstanceOf(RevisionConflictError)
    expect(conflict?.current).toBeNull()
    expect(asConflict(new Error('outro'))).toBeNull()
    expect(
      asConflict(new ApiError({ status: 409, code: 'workflow_limit', message: 'x' })),
    ).toBeNull()
  })

  it('importa mandando o texto do arquivo como JSON', async () => {
    const fetchMock = stubFetch(() => json({ summary: SUMMARY, migratedFrom: 1 }, 201))
    const result = await workflowsApi.importAgentFile('{"format":"agentis.agent"}')
    expect(result.migratedFrom).toBe(1)
    const init = fetchMock.mock.calls[0]?.[1]
    expect(init?.body).toBe('{"format":"agentis.agent"}')
    expect((init?.headers as Record<string, string>)['Content-Type']).toBe('application/json')
  })

  it('exclui e restaura', async () => {
    const fetchMock = stubFetch((url) =>
      url.endsWith('/restore') ? json(SUMMARY) : new Response(null, { status: 204 }),
    )
    await workflowsApi.remove('w1')
    expect(fetchMock.mock.calls[0]?.[1].method).toBe('DELETE')
    expect((await workflowsApi.restore('w1')).id).toBe('w1')
  })
})

describe('contrato', () => {
  it('a miniatura inválida vira nula em vez de derrubar a listagem', () => {
    const parsed = workflowSummarySchema.parse({ ...SUMMARY, thumbnail: { nodes: 'x' } })
    expect(parsed.thumbnail).toBeNull()
  })

  it('aplica padrões para campos novos', () => {
    const { delegationCount: _drop, lastEditSource: _source, ...legacy } = SUMMARY
    void _drop
    void _source
    const parsed = workflowSummarySchema.parse(legacy)
    expect(parsed.delegationCount).toBe(0)
    expect(parsed.lastEditSource).toBe('web')
  })
})
