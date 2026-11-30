import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { eq } from 'drizzle-orm'
import { z } from 'zod'
import { workflows } from '../src/db/schema'
import { createTestApp, createUser, createWorkflow, type TestUser } from './helpers'
import { teamWorkspace } from './workspaces'

const t = createTestApp()
let owner: TestUser
let intruder: TestUser
beforeEach(async () => {
  await t.reset()
  owner = await createUser(t)
  intruder = await createUser(t)
})
afterAll(() => t.close())

interface RouteCase {
  method: string
  path: string
  body?: (id: string) => unknown
}

const CASES: RouteCase[] = [
  { method: 'GET', path: '/api/workflows/:id' },
  { method: 'GET', path: '/api/workflows/:id/head' },
  { method: 'GET', path: '/api/workflows/:id/events' },
  {
    method: 'PUT',
    path: '/api/workflows/:id',
    body: (id) => ({ revision: 1, document: { ...teamWorkspace('Invasor'), id } }),
  },
  { method: 'PATCH', path: '/api/workflows/:id', body: () => ({ name: 'Invadido' }) },
  { method: 'DELETE', path: '/api/workflows/:id' },
  { method: 'POST', path: '/api/workflows/:id/duplicate', body: () => ({}) },
  { method: 'POST', path: '/api/workflows/:id/restore' },
]

function registeredIdRoutes(): string[] {
  return t.app.routes
    .filter((route) => route.path.startsWith('/api/workflows/:id') && route.method !== 'ALL')
    .map((route) => `${route.method} ${route.path}`)
}

describe('isolamento por dono', () => {
  it('toda rota de workflow com :id tem um caso de negação neste teste', () => {
    const covered = new Set(CASES.map((item) => `${item.method} ${item.path}`))
    const missing = registeredIdRoutes().filter((route) => !covered.has(route))
    expect(missing).toEqual([])
  })

  it.each(CASES)(
    '$method $path: outro usuário recebe 404 e o original fica intacto',
    async (item) => {
      const created = await createWorkflow(t, owner, { name: 'Privado' })
      const path = item.path.replace(':id', created.id)
      const response = await t.call(path, {
        method: item.method,
        cookie: intruder.cookie,
        ...(item.body === undefined ? {} : { json: item.body(created.id) }),
      })
      expect(response.status).toBe(404)
      const [row] = await t.db.select().from(workflows).where(eq(workflows.id, created.id))
      expect(row?.revision).toBe(1)
      expect(row?.deletedAt).toBeNull()
      expect(row?.name).toBe('Privado')
      expect(row?.ownerId).toBe(owner.id)
    },
  )

  it('restaurar o workflow excluído de outro usuário também dá 404', async () => {
    const created = await createWorkflow(t, owner)
    await t.call(`/api/workflows/${created.id}`, { method: 'DELETE', cookie: owner.cookie })
    const response = await t.call(`/api/workflows/${created.id}/restore`, {
      method: 'POST',
      cookie: intruder.cookie,
    })
    expect(response.status).toBe(404)
    const [row] = await t.db.select().from(workflows).where(eq(workflows.id, created.id))
    expect(row?.deletedAt).not.toBeNull()
  })

  it('a lista de cada usuário traz só os seus workflows', async () => {
    await createWorkflow(t, owner, { name: 'Do dono' })
    await createWorkflow(t, intruder, { name: 'Do intruso' })
    const list = await t.call('/api/workflows', { cookie: intruder.cookie })
    const body = z
      .object({ items: z.array(z.object({ name: z.string() })), total: z.number() })
      .parse(await list.json())
    expect(body.items.map((item) => item.name)).toEqual(['Do intruso'])
    expect(body.total).toBe(1)
  })

  it('importar nunca reaproveita o id do arquivo de outro usuário', async () => {
    const created = await createWorkflow(t, owner)
    const detail = await t.call(`/api/workflows/${created.id}`, { cookie: owner.cookie })
    const document = z
      .object({ document: z.record(z.string(), z.unknown()) })
      .parse(await detail.json()).document
    const text = JSON.stringify({
      format: 'agentis.agent',
      version: 2,
      savedAt: new Date().toISOString(),
      app: { name: 'Agentis', version: '0.1.0' },
      workspace: document,
    })
    const response = await t.call('/api/workflows/import', { cookie: intruder.cookie, text })
    expect(response.status).toBe(201)
    const rows = await t.db.select().from(workflows)
    expect(rows.filter((row) => row.id === created.id)).toHaveLength(1)
    expect(rows).toHaveLength(2)
  })
})

describe('autenticação obrigatória', () => {
  const paths: [string, string][] = [
    ['GET', '/api/workflows'],
    ['POST', '/api/workflows'],
    ['POST', '/api/workflows/import'],
    ['GET', '/api/workflows/00000000-0000-4000-8000-000000000000'],
    ['PUT', '/api/workflows/00000000-0000-4000-8000-000000000000'],
    ['DELETE', '/api/workflows/00000000-0000-4000-8000-000000000000'],
    ['GET', '/api/workflows/00000000-0000-4000-8000-000000000000/events'],
    ['GET', '/api/mcp-tokens'],
    ['POST', '/api/mcp-tokens'],
    ['DELETE', '/api/mcp-tokens/00000000-0000-4000-8000-000000000000'],
  ]

  it.each(paths)('%s %s sem sessão responde 401', async (method, path) => {
    const response = await t.call(path, { method, ...(method === 'GET' ? {} : { json: {} }) })
    expect(response.status).toBe(401)
  })

  it('cookie inventado responde 401', async () => {
    const response = await t.call('/api/workflows', { cookie: 'agentis.session_token=abc.def' })
    expect(response.status).toBe(401)
  })
})
