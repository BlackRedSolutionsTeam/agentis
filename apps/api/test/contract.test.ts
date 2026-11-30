import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import {
  configSchema,
  importResultSchema,
  mcpTokenCreatedSchema,
  mcpTokenListSchema,
  revisionConflictSchema,
  saveResultSchema,
  workflowDetailSchema,
  workflowHeadSchema,
  workflowListSchema,
} from '@agentis/core/contract'
import { createTestApp, createUser, createWorkflow, type TestUser } from './helpers'

const t = createTestApp()
let user: TestUser
beforeEach(async () => {
  await t.reset()
  user = await createUser(t)
})
afterAll(() => t.close())

function parse<T>(schema: { parse: (input: unknown) => T }, body: unknown): T {
  return schema.parse(body)
}

describe('respostas reais da API contra os schemas do core que o web usa', () => {
  it('config pública', async () => {
    const response = await t.call('/api/config')
    const config = parse(configSchema, await response.json())
    expect(config.password.minLength).toBe(12)
  })

  it('criar, ler, salvar, cabeçalho, listar e conflito', async () => {
    const created = await createWorkflow(t, user, { example: true })
    const list = await t.call('/api/workflows', { cookie: user.cookie })
    const listed = parse(workflowListSchema, await list.json())
    expect(listed.items[0]?.thumbnail?.edges.some((edge) => edge.kind === 'delegation')).toBe(true)

    const read = await t.call(`/api/workflows/${created.id}`, { cookie: user.cookie })
    const detail = parse(workflowDetailSchema, await read.json())
    expect(detail.document).toMatchObject({ id: created.id })

    const head = await t.call(`/api/workflows/${created.id}/head`, { cookie: user.cookie })
    parse(workflowHeadSchema, await head.json())

    const save = await t.call(`/api/workflows/${created.id}`, {
      method: 'PUT',
      cookie: user.cookie,
      json: { revision: detail.revision, document: detail.document },
    })
    const saved = parse(saveResultSchema, await save.json())
    expect(saved.revision).toBe(detail.revision + 1)

    const stale = await t.call(`/api/workflows/${created.id}`, {
      method: 'PUT',
      cookie: user.cookie,
      json: { revision: detail.revision, document: detail.document },
    })
    expect(stale.status).toBe(409)
    const problem = (await stale.json()) as { current: unknown }
    parse(revisionConflictSchema, problem.current)
  })

  it('importar e tokens MCP', async () => {
    const created = await createWorkflow(t, user, { example: true })
    const read = await t.call(`/api/workflows/${created.id}`, { cookie: user.cookie })
    const detail = parse(workflowDetailSchema, await read.json())
    const imported = await t.call('/api/workflows/import', {
      cookie: user.cookie,
      text: JSON.stringify({
        format: 'agentis.agent',
        version: 2,
        savedAt: new Date().toISOString(),
        app: { name: 'Agentis', version: '0.1.0' },
        workspace: detail.document,
      }),
    })
    expect(imported.status).toBe(201)
    parse(importResultSchema, await imported.json())

    const token = await t.call('/api/mcp-tokens', {
      cookie: user.cookie,
      json: { name: 'Contrato', scope: 'write', expiresInDays: 30 },
    })
    expect(token.status).toBe(201)
    parse(mcpTokenCreatedSchema, await token.json())
    const tokens = await t.call('/api/mcp-tokens', { cookie: user.cookie })
    expect(parse(mcpTokenListSchema, await tokens.json()).items).toHaveLength(1)
  })
})
