import { eq, sql } from 'drizzle-orm'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { z } from 'zod'
import { projects, workflows } from '../src/db/schema'
import {
  createTestApp,
  createUser,
  createWorkflow,
  listSchema,
  problemSchema,
  readJson,
  summarySchema,
  type TestApp,
  type TestUser,
} from './helpers'

const t = createTestApp()
let user: TestUser
beforeEach(async () => {
  await t.reset()
  user = await createUser(t)
})
afterAll(() => t.close())

const projectSchema = z.object({
  id: z.string(),
  name: z.string(),
  color: z.string(),
  position: z.number(),
  workflowCount: z.number(),
  createdAt: z.string(),
  updatedAt: z.string(),
})

const projectListSchema = z.object({
  items: z.array(projectSchema),
  unassignedCount: z.number(),
})

const deletedSchema = z.object({
  movedWorkflowIds: z.array(z.string()),
  restorableUntil: z.string(),
})

async function createProject(
  app: TestApp,
  owner: TestUser,
  json: { name: string; color?: string },
): Promise<z.output<typeof projectSchema>> {
  const response = await app.call('/api/projects', { cookie: owner.cookie, json })
  if (response.status !== 201) throw new Error(`Criar projeto falhou: ${response.status}`)
  return readJson(response, projectSchema)
}

async function listProjects(): Promise<z.output<typeof projectListSchema>> {
  return readJson(await t.call('/api/projects', { cookie: user.cookie }), projectListSchema)
}

async function listWorkflows(query = ''): Promise<z.output<typeof listSchema>> {
  return readJson(await t.call(`/api/workflows${query}`, { cookie: user.cookie }), listSchema)
}

async function codeOf(response: Response): Promise<string> {
  return (await readJson(response, problemSchema)).code
}

function patchProject(id: string, json: unknown): Promise<Response> {
  return t.call(`/api/projects/${id}`, { method: 'PATCH', cookie: user.cookie, json })
}

function move(workflowIds: string[], projectId: string | null): Promise<Response> {
  return t.call('/api/workflows/move', { cookie: user.cookie, json: { workflowIds, projectId } })
}

async function rowOf(id: string) {
  const [row] = await t.db.select().from(workflows).where(eq(workflows.id, id))
  return row
}

describe('criar, listar, renomear e mudar a cor', () => {
  it('cria com a cor menos usada, no fim da ordem, e lista com as contagens', async () => {
    const first = await createProject(t, user, { name: '  Cliente Acme  ' })
    expect(first).toMatchObject({ name: 'Cliente Acme', color: 'red', workflowCount: 0 })
    const second = await createProject(t, user, { name: 'Interno' })
    expect(second.color).toBe('blue')
    expect(second.position).toBeGreaterThan(first.position)
    const third = await createProject(t, user, { name: 'Roxo', color: 'purple' })
    expect(third.color).toBe('purple')

    await createWorkflow(t, user, { name: 'Dentro', projectId: first.id })
    await createWorkflow(t, user, { name: 'Fora' })
    const list = await listProjects()
    expect(list.items.map((item) => item.name)).toEqual(['Cliente Acme', 'Interno', 'Roxo'])
    expect(list.items[0]?.workflowCount).toBe(1)
    expect(list.unassignedCount).toBe(1)
  })

  it('renomeia e muda a cor', async () => {
    const project = await createProject(t, user, { name: 'Antigo' })
    const response = await patchProject(project.id, { name: 'Novo', color: 'green' })
    expect(response.status).toBe(200)
    const updated = await readJson(response, projectSchema)
    expect(updated).toMatchObject({ name: 'Novo', color: 'green', position: project.position })
  })

  it('recusa nome vazio, longo demais e corpo sem campos', async () => {
    expect(
      (await t.call('/api/projects', { cookie: user.cookie, json: { name: ' ' } })).status,
    ).toBe(422)
    expect(
      (await t.call('/api/projects', { cookie: user.cookie, json: { name: 'a'.repeat(81) } }))
        .status,
    ).toBe(422)
    const project = await createProject(t, user, { name: 'Ok' })
    expect((await patchProject(project.id, {})).status).toBe(422)
    expect((await patchProject(project.id, { color: 'magenta' })).status).toBe(422)
  })

  it('nome repetido sem diferenciar maiúsculas nem acentos responde 409', async () => {
    const project = await createProject(t, user, { name: 'Ação Rápida' })
    const other = await createProject(t, user, { name: 'Outro' })
    const duplicated = await t.call('/api/projects', {
      cookie: user.cookie,
      json: { name: 'acao rapida' },
    })
    expect(duplicated.status).toBe(409)
    expect(await codeOf(duplicated)).toBe('project_name_taken')
    const renamed = await patchProject(other.id, { name: 'AÇÃO RÁPIDA' })
    expect(renamed.status).toBe(409)
    expect((await patchProject(project.id, { name: 'ação rápida' })).status).toBe(200)
  })

  it('o 1.001º projeto ativo responde 409 project_limit', async () => {
    await t.db.execute(sql`
      insert into projects (owner_id, name, name_key, color, position)
      select ${user.id}, 'p' || n, 'p' || n, 'red', n from generate_series(1, 1000) as n
    `)
    const response = await t.call('/api/projects', { cookie: user.cookie, json: { name: 'Extra' } })
    expect(response.status).toBe(409)
    expect(await codeOf(response)).toBe('project_limit')
  })

  it('a 61ª criação na mesma hora recebe 429 com Retry-After', async () => {
    const limited = createTestApp({ rateLimit: true })
    await limited.reset()
    const person = await createUser(limited)
    const statuses: number[] = []
    let last: Response | undefined
    for (let index = 0; index < 61; index += 1) {
      last = await limited.call('/api/projects', {
        cookie: person.cookie,
        json: { name: `Projeto ${index}` },
      })
      statuses.push(last.status)
    }
    await limited.close()
    expect(statuses.slice(0, 60).every((status) => status === 201)).toBe(true)
    expect(statuses[60]).toBe(429)
    expect(last?.headers.get('retry-after')).not.toBeNull()
  })
})

describe('reordenar', () => {
  it('põe no início, no meio e no fim pelo id do anterior', async () => {
    const a = await createProject(t, user, { name: 'A' })
    const b = await createProject(t, user, { name: 'B' })
    const c = await createProject(t, user, { name: 'C' })
    const names = async () => (await listProjects()).items.map((item) => item.name)

    expect((await patchProject(c.id, { after: null })).status).toBe(200)
    expect(await names()).toEqual(['C', 'A', 'B'])
    expect((await patchProject(b.id, { after: c.id })).status).toBe(200)
    expect(await names()).toEqual(['C', 'B', 'A'])
    expect((await patchProject(c.id, { after: a.id })).status).toBe(200)
    expect(await names()).toEqual(['B', 'A', 'C'])
  })

  it('anterior inexistente ou o próprio projeto respondem 404', async () => {
    const a = await createProject(t, user, { name: 'A' })
    expect(
      (await patchProject(a.id, { after: '00000000-0000-4000-8000-000000000000' })).status,
    ).toBe(404)
    expect((await patchProject(a.id, { after: a.id })).status).toBe(404)
  })

  it('reespaça quando os vizinhos estão colados', async () => {
    const a = await createProject(t, user, { name: 'A' })
    const b = await createProject(t, user, { name: 'B' })
    const c = await createProject(t, user, { name: 'C' })
    await t.db.execute(sql`update projects set position = 1 where id = ${a.id}`)
    await t.db.execute(
      sql`update projects set position = 1 + 2.220446049250313e-16 where id = ${b.id}`,
    )
    expect((await patchProject(c.id, { after: a.id })).status).toBe(200)
    const list = await listProjects()
    expect(list.items.map((item) => item.name)).toEqual(['A', 'C', 'B'])
    expect(list.items.map((item) => item.position)).toEqual([1, 2, 3])
  })
})

describe('excluir e restaurar', () => {
  it('excluir leva os workflows para Sem projeto e restaurar os devolve, menos os movidos', async () => {
    const project = await createProject(t, user, { name: 'Acme' })
    const other = await createProject(t, user, { name: 'Outro' })
    const stays = await createWorkflow(t, user, { name: 'Fica', projectId: project.id })
    const moved = await createWorkflow(t, user, { name: 'Muda', projectId: project.id })
    const response = await t.call(`/api/projects/${project.id}`, {
      method: 'DELETE',
      cookie: user.cookie,
    })
    expect(response.status).toBe(200)
    const deleted = await readJson(response, deletedSchema)
    expect([...deleted.movedWorkflowIds].sort()).toEqual([stays.id, moved.id].sort())
    expect(Date.parse(deleted.restorableUntil)).toBeGreaterThan(Date.now() + 59 * 60_000)

    const afterDelete = await listProjects()
    expect(afterDelete.items.map((item) => item.name)).toEqual(['Outro'])
    expect(afterDelete.unassignedCount).toBe(2)
    const none = await listWorkflows('?project=none')
    expect(none.items.every((item) => item.projectId === null)).toBe(true)
    expect(none.total).toBe(2)

    expect((await move([moved.id], other.id)).status).toBe(200)
    const restored = await t.call(`/api/projects/${project.id}/restore`, {
      method: 'POST',
      cookie: user.cookie,
    })
    expect(restored.status).toBe(200)
    expect((await readJson(restored, projectSchema)).workflowCount).toBe(1)
    const inProject = await listWorkflows(`?project=${project.id}`)
    expect(inProject.items.map((item) => item.id)).toEqual([stays.id])
  })

  it('restaurar depois de 1 hora responde 404', async () => {
    const project = await createProject(t, user, { name: 'Velho' })
    await t.call(`/api/projects/${project.id}`, { method: 'DELETE', cookie: user.cookie })
    await t.db.execute(sql`update projects set deleted_at = now() - interval '2 hours'`)
    const response = await t.call(`/api/projects/${project.id}/restore`, {
      method: 'POST',
      cookie: user.cookie,
    })
    expect(response.status).toBe(404)
  })

  it('restaurar com o nome já tomado responde 409 project_name_taken', async () => {
    const project = await createProject(t, user, { name: 'Acme' })
    await t.call(`/api/projects/${project.id}`, { method: 'DELETE', cookie: user.cookie })
    await createProject(t, user, { name: 'ACME' })
    const response = await t.call(`/api/projects/${project.id}/restore`, {
      method: 'POST',
      cookie: user.cookie,
    })
    expect(response.status).toBe(409)
    expect(await codeOf(response)).toBe('project_name_taken')
  })

  it('a limpeza apaga o projeto vencido e zera o project_id', async () => {
    const project = await createProject(t, user, { name: 'Expira' })
    const workflow = await createWorkflow(t, user, { projectId: project.id })
    await t.call(`/api/projects/${project.id}`, { method: 'DELETE', cookie: user.cookie })
    expect((await rowOf(workflow.id))?.projectId).toBe(project.id)
    await t.db.execute(sql`update projects set deleted_at = now() - interval '2 hours'`)
    await t.services.workflows.purgeExpired()
    expect(await t.db.select().from(projects).where(eq(projects.id, project.id))).toHaveLength(0)
    expect((await rowOf(workflow.id))?.projectId).toBeNull()
  })

  it('excluir um projeto inexistente ou já excluído responde 404', async () => {
    const project = await createProject(t, user, { name: 'Uma vez' })
    const del = () =>
      t.call(`/api/projects/${project.id}`, { method: 'DELETE', cookie: user.cookie })
    expect((await del()).status).toBe(200)
    expect((await del()).status).toBe(404)
  })
})

describe('workflows nos projetos', () => {
  it('cria no projeto, filtra a lista por projeto e por Sem projeto', async () => {
    const project = await createProject(t, user, { name: 'Acme' })
    const inside = await createWorkflow(t, user, { name: 'Dentro', projectId: project.id })
    await createWorkflow(t, user, { name: 'Fora' })
    const filtered = await listWorkflows(`?project=${project.id}`)
    expect(filtered.items.map((item) => item.id)).toEqual([inside.id])
    expect(filtered.items[0]?.projectId).toBe(project.id)
    const none = await listWorkflows('?project=none')
    expect(none.items.map((item) => item.name)).toEqual(['Fora'])
    expect((await listWorkflows()).total).toBe(2)
    expect((await t.call('/api/workflows?project=abc', { cookie: user.cookie })).status).toBe(422)
  })

  it('importa direto no projeto', async () => {
    const project = await createProject(t, user, { name: 'Acme' })
    const created = await createWorkflow(t, user, { example: true })
    const text = JSON.stringify({
      format: 'agentis.agent',
      version: 2,
      savedAt: new Date().toISOString(),
      app: { name: 'Agentis', version: '0.1.0' },
      workspace: created.document,
    })
    const response = await t.call(`/api/workflows/import?project=${project.id}`, {
      cookie: user.cookie,
      text,
    })
    expect(response.status).toBe(201)
    const body = await readJson(response, z.object({ summary: summarySchema }))
    expect(body.summary.projectId).toBe(project.id)
  })

  it('mover pelo PATCH não muda revision nem updatedAt e não publica evento', async () => {
    const project = await createProject(t, user, { name: 'Acme' })
    const created = await createWorkflow(t, user)
    const before = await rowOf(created.id)
    const received: string[] = []
    const subscription = t.services.events.subscribe(
      created.id,
      user.id,
      (event) => received.push(event.type),
      () => undefined,
    )
    const response = await t.call(`/api/workflows/${created.id}`, {
      method: 'PATCH',
      cookie: user.cookie,
      json: { projectId: project.id },
    })
    subscription.close()
    expect(response.status).toBe(200)
    const summary = await readJson(response, summarySchema)
    expect(summary.projectId).toBe(project.id)
    expect(summary.revision).toBe(before?.revision)
    const after = await rowOf(created.id)
    expect(after?.revision).toBe(before?.revision)
    expect(after?.updatedAt.toISOString()).toBe(before?.updatedAt.toISOString())
    expect(received).toEqual([])

    const back = await t.call(`/api/workflows/${created.id}`, {
      method: 'PATCH',
      cookie: user.cookie,
      json: { projectId: null, revision: 99 },
    })
    expect(back.status).toBe(200)
    expect((await readJson(back, summarySchema)).projectId).toBeNull()
  })

  it('PATCH com nome e projeto aplica os dois', async () => {
    const project = await createProject(t, user, { name: 'Acme' })
    const created = await createWorkflow(t, user)
    const response = await t.call(`/api/workflows/${created.id}`, {
      method: 'PATCH',
      cookie: user.cookie,
      json: { name: 'Renomeado', projectId: project.id },
    })
    expect(response.status).toBe(200)
    expect(await readJson(response, summarySchema)).toMatchObject({
      name: 'Renomeado',
      projectId: project.id,
      revision: 2,
    })
  })

  it('mover em lote é tudo ou nada', async () => {
    const project = await createProject(t, user, { name: 'Acme' })
    const a = await createWorkflow(t, user, { name: 'A' })
    const b = await createWorkflow(t, user, { name: 'B' })
    const missing = '00000000-0000-4000-8000-000000000000'
    const failed = await move([a.id, b.id, missing], project.id)
    expect(failed.status).toBe(404)
    expect((await rowOf(a.id))?.projectId).toBeNull()
    expect((await rowOf(b.id))?.projectId).toBeNull()

    const response = await move([a.id, b.id, a.id], project.id)
    expect(response.status).toBe(200)
    expect(await readJson(response, z.object({ moved: z.number() }))).toEqual({ moved: 2 })
    expect((await rowOf(a.id))?.projectId).toBe(project.id)
    expect((await rowOf(a.id))?.revision).toBe(1)

    const tooMany = Array.from({ length: 101 }, () => a.id)
    expect((await move(tooMany, null)).status).toBe(422)
    expect((await move([], null)).status).toBe(422)
  })

  it('projeto excluído como destino responde 404', async () => {
    const project = await createProject(t, user, { name: 'Acme' })
    const created = await createWorkflow(t, user)
    await t.call(`/api/projects/${project.id}`, { method: 'DELETE', cookie: user.cookie })
    expect((await move([created.id], project.id)).status).toBe(404)
    const create = await t.call('/api/workflows', {
      cookie: user.cookie,
      json: { projectId: project.id },
    })
    expect(create.status).toBe(404)
  })

  it('duplicar mantém o projeto do original', async () => {
    const project = await createProject(t, user, { name: 'Acme' })
    const created = await createWorkflow(t, user, { projectId: project.id })
    const response = await t.call(`/api/workflows/${created.id}/duplicate`, {
      cookie: user.cookie,
      json: {},
    })
    expect(response.status).toBe(201)
    expect((await readJson(response, summarySchema)).projectId).toBe(project.id)
  })

  it('restaurar workflow cujo projeto foi excluído o leva para Sem projeto', async () => {
    const project = await createProject(t, user, { name: 'Acme' })
    const created = await createWorkflow(t, user, { projectId: project.id })
    await t.call(`/api/workflows/${created.id}`, { method: 'DELETE', cookie: user.cookie })
    await t.call(`/api/projects/${project.id}`, { method: 'DELETE', cookie: user.cookie })
    const response = await t.call(`/api/workflows/${created.id}/restore`, {
      method: 'POST',
      cookie: user.cookie,
    })
    expect(response.status).toBe(200)
    expect((await readJson(response, summarySchema)).projectId).toBeNull()
    expect((await rowOf(created.id))?.projectId).toBeNull()
  })

  it('restaurar workflow com o projeto ativo o devolve ao projeto', async () => {
    const project = await createProject(t, user, { name: 'Acme' })
    const created = await createWorkflow(t, user, { projectId: project.id })
    await t.call(`/api/workflows/${created.id}`, { method: 'DELETE', cookie: user.cookie })
    const response = await t.call(`/api/workflows/${created.id}/restore`, {
      method: 'POST',
      cookie: user.cookie,
    })
    expect((await readJson(response, summarySchema)).projectId).toBe(project.id)
  })
})
