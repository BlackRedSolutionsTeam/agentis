import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import {
  configSchema,
  importResultSchema,
  mcpTokenCreatedSchema,
  mcpTokenListSchema,
  projectDeletedSchema,
  projectListSchema,
  projectSummarySchema,
  revisionConflictSchema,
  saveResultSchema,
  workflowDetailSchema,
  workflowHeadSchema,
  workflowListSchema,
  workflowMoveResultSchema,
  workflowSummarySchema,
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

  it('projetos: criar, listar, renomear, mover workflow, excluir e restaurar', async () => {
    const created = await t.call('/api/projects', {
      cookie: user.cookie,
      json: { name: 'Contrato' },
    })
    expect(created.status).toBe(201)
    const project = parse(projectSummarySchema, await created.json())

    const workflow = await createWorkflow(t, user, { projectId: project.id })
    const list = await t.call(`/api/workflows?project=${project.id}`, { cookie: user.cookie })
    const listed = parse(workflowListSchema, await list.json())
    expect(listed.items[0]?.projectId).toBe(project.id)

    const projects = await t.call('/api/projects', { cookie: user.cookie })
    const projectList = parse(projectListSchema, await projects.json())
    expect(projectList.items[0]?.workflowCount).toBe(1)

    const renamed = await t.call(`/api/projects/${project.id}`, {
      method: 'PATCH',
      cookie: user.cookie,
      json: { name: 'Contrato 2', color: 'cyan' },
    })
    parse(projectSummarySchema, await renamed.json())

    const patched = await t.call(`/api/workflows/${workflow.id}`, {
      method: 'PATCH',
      cookie: user.cookie,
      json: { projectId: null },
    })
    expect(parse(workflowSummarySchema, await patched.json()).projectId).toBeNull()

    const moved = await t.call('/api/workflows/move', {
      cookie: user.cookie,
      json: { workflowIds: [workflow.id], projectId: project.id },
    })
    expect(parse(workflowMoveResultSchema, await moved.json()).moved).toBe(1)

    const deleted = await t.call(`/api/projects/${project.id}`, {
      method: 'DELETE',
      cookie: user.cookie,
    })
    expect(parse(projectDeletedSchema, await deleted.json()).movedWorkflowIds).toEqual([
      workflow.id,
    ])
    const restored = await t.call(`/api/projects/${project.id}/restore`, {
      method: 'POST',
      cookie: user.cookie,
    })
    parse(projectSummarySchema, await restored.json())
  })
})
