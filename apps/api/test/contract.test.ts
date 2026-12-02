import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import {
  alreadyImportedProblemSchema,
  communityListingDetailSchema,
  communityListingPageSchema,
  communityStarResultSchema,
  communityStatusResultSchema,
  configSchema,
  liveClearResultSchema,
  liveDemoResultSchema,
  liveSnapshotSchema,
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
import { teamWorkspace } from './workspaces'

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
  it('sala ao vivo: demonstração, retrato e limpeza', async () => {
    const demo = await t.call('/api/live/demo', { method: 'POST', cookie: user.cookie, json: {} })
    const started = parse(liveDemoResultSchema, await demo.json())
    t.services.liveDemo.stopUser(user.id)
    const agent = started.run.agents[0]?.key ?? 'agente'
    const reported = t.services.live.report(user.id, started.run.id, {
      agent,
      status: 'done',
      metrics: { durationMs: 1200, tokensIn: 300, tokensOut: 40, toolCalls: 2 },
    })
    expect(reported.ok).toBe(true)
    t.services.live.finish(user.id, started.run.id, { status: 'done', summary: 'ok' })
    const live = await t.call('/api/live', { cookie: user.cookie })
    const snapshot = parse(liveSnapshotSchema, await live.json())
    expect(snapshot.runs[0]?.status).toBe('done')
    expect(snapshot.runs[0]?.agents.find((item) => item.key === agent)?.metrics).toEqual({
      durationMs: 1200,
      tokensIn: 300,
      tokensOut: 40,
      toolCalls: 2,
    })
    const clear = await t.call('/api/live/clear', { method: 'POST', cookie: user.cookie, json: {} })
    expect(parse(liveClearResultSchema, await clear.json()).runIds).toEqual([started.run.id])
  })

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

  it('tokens MCP', async () => {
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

  it('comunidade: compartilhar, listar, detalhe, estrela, importar e desvincular', async () => {
    const reader = await createUser(t)
    const created = await createWorkflow(t, user)
    await t.call(`/api/workflows/${created.id}`, {
      method: 'PUT',
      cookie: user.cookie,
      json: { revision: 1, document: { ...teamWorkspace('Contrato'), id: created.id } },
    })

    const before = await t.call(`/api/workflows/${created.id}/community`, { cookie: user.cookie })
    expect(parse(communityStatusResultSchema, await before.json())).toBeNull()
    const shared = await t.call(`/api/workflows/${created.id}/community`, {
      method: 'PUT',
      cookie: user.cookie,
      json: { shared: true },
    })
    const status = parse(communityStatusResultSchema, await shared.json())
    if (status === null) throw new Error('Sem listagem.')
    const { listingId } = status

    const list = await t.call('/api/workflows', { cookie: user.cookie })
    expect(parse(workflowListSchema, await list.json()).items[0]?.community).toEqual({
      kind: 'source',
      listingId,
      shared: true,
    })

    const page = await t.call('/api/community?sort=recent', { cookie: reader.cookie })
    expect(parse(communityListingPageSchema, await page.json()).items[0]?.id).toBe(listingId)
    const detail = await t.call(`/api/community/${listingId}`, { cookie: reader.cookie })
    expect(parse(communityListingDetailSchema, await detail.json()).agents).toHaveLength(2)

    const star = await t.call(`/api/community/${listingId}/star`, {
      method: 'PUT',
      cookie: reader.cookie,
    })
    expect(parse(communityStarResultSchema, await star.json()).starCount).toBe(1)
    const unstar = await t.call(`/api/community/${listingId}/star`, {
      method: 'DELETE',
      cookie: reader.cookie,
    })
    expect(parse(communityStarResultSchema, await unstar.json()).starred).toBe(false)

    const imported = await t.call(`/api/community/${listingId}/import`, {
      cookie: reader.cookie,
      json: { projectId: null },
    })
    expect(imported.status).toBe(201)
    const copy = parse(workflowSummarySchema, await imported.json())
    expect(copy.community).toEqual({ kind: 'copy', listingId, following: true })

    const again = await t.call(`/api/community/${listingId}/import`, {
      cookie: reader.cookie,
      json: {},
    })
    expect(parse(alreadyImportedProblemSchema, await again.json()).workflowId).toBe(copy.id)

    const detached = await t.call(`/api/workflows/${copy.id}/detach`, {
      method: 'POST',
      cookie: reader.cookie,
    })
    expect(parse(workflowSummarySchema, await detached.json()).community).toBeNull()
  })
})
