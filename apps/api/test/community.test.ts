import { eq, sql } from 'drizzle-orm'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { z } from 'zod'
import {
  communityListingDetailSchema,
  communityListingPageSchema,
  communityStarResultSchema,
  communityStatusResultSchema,
  workflowSummarySchema,
} from '@agentis/core/contract'
import { communityListings, workflows } from '../src/db/schema'
import {
  createTestApp,
  createUser,
  createWorkflow,
  detailSchema,
  listSchema,
  problemSchema,
  readJson,
  type TestApp,
  type TestUser,
} from './helpers'
import { teamWorkspace } from './workspaces'

const t = createTestApp()
let author: TestUser
let reader: TestUser
beforeEach(async () => {
  await t.reset()
  author = await createUser(t, { name: 'Autora' })
  reader = await createUser(t, { name: 'Leitor' })
})
afterAll(() => t.close())

async function teamWorkflow(owner: TestUser, name = 'Time de revisão'): Promise<string> {
  const created = await createWorkflow(t, owner)
  const response = await t.call(`/api/workflows/${created.id}`, {
    method: 'PUT',
    cookie: owner.cookie,
    json: { revision: 1, document: { ...teamWorkspace(name), id: created.id } },
  })
  if (response.status !== 200) throw new Error(`Salvar falhou: ${response.status}`)
  return created.id
}

function share(owner: TestUser, id: string, shared = true): Promise<Response> {
  return t.call(`/api/workflows/${id}/community`, {
    method: 'PUT',
    cookie: owner.cookie,
    json: { shared },
  })
}

async function sharedListing(
  owner: TestUser,
  name?: string,
): Promise<{ id: string; listingId: string }> {
  const id = await teamWorkflow(owner, name)
  const response = await share(owner, id)
  expect(response.status).toBe(200)
  const status = communityStatusResultSchema.parse(await response.json())
  if (status === null) throw new Error('Sem listagem.')
  return { id, listingId: status.listingId }
}

function importListing(
  user: TestUser,
  listingId: string,
  json: unknown = {},
  app: TestApp = t,
): Promise<Response> {
  return app.call(`/api/community/${listingId}/import`, { cookie: user.cookie, json })
}

async function importOk(user: TestUser, listingId: string, json: unknown = {}) {
  const response = await importListing(user, listingId, json)
  expect(response.status).toBe(201)
  return workflowSummarySchema.parse(await response.json())
}

async function codeOf(response: Response): Promise<string> {
  return (await readJson(response, problemSchema)).code
}

async function listCommunity(user: TestUser, query = '') {
  const response = await t.call(`/api/community${query}`, { cookie: user.cookie })
  expect(response.status).toBe(200)
  return communityListingPageSchema.parse(await response.json())
}

async function readDocument(user: TestUser, id: string) {
  const response = await t.call(`/api/workflows/${id}`, { cookie: user.cookie })
  expect(response.status).toBe(200)
  return readJson(response, detailSchema)
}

async function renameOriginal(owner: TestUser, id: string, name: string): Promise<void> {
  const response = await t.call(`/api/workflows/${id}`, {
    method: 'PATCH',
    cookie: owner.cookie,
    json: { name },
  })
  expect(response.status).toBe(200)
}

async function rowOf(id: string) {
  const [row] = await t.db.select().from(workflows).where(eq(workflows.id, id))
  return row
}

function star(user: TestUser, listingId: string, method: 'PUT' | 'DELETE' = 'PUT') {
  return t.call(`/api/community/${listingId}/star`, { method, cookie: user.cookie })
}

describe('compartilhar', () => {
  it('liga, desliga e religa mantendo id e estrelas', async () => {
    const { id, listingId } = await sharedListing(author)
    expect((await star(reader, listingId)).status).toBe(200)

    const off = await share(author, id, false)
    const unshared = communityStatusResultSchema.parse(await off.json())
    expect(unshared).toMatchObject({ listingId, shared: false, starCount: 1 })
    expect((await listCommunity(reader)).total).toBe(0)
    expect((await t.call(`/api/community/${listingId}`, { cookie: reader.cookie })).status).toBe(
      404,
    )

    const on = communityStatusResultSchema.parse(await (await share(author, id)).json())
    expect(on).toMatchObject({ listingId, shared: true, starCount: 1, copyCount: 0 })

    const status = await t.call(`/api/workflows/${id}/community`, { cookie: author.cookie })
    expect(communityStatusResultSchema.parse(await status.json())?.listingId).toBe(listingId)
  })

  it('status de workflow nunca compartilhado é null', async () => {
    const id = await teamWorkflow(author)
    const response = await t.call(`/api/workflows/${id}/community`, { cookie: author.cookie })
    expect(await response.json()).toBeNull()
    expect(await (await share(author, id, false)).json()).toBeNull()
  })

  it('workflow sem agente responde 422 listing_empty', async () => {
    const created = await createWorkflow(t, author)
    const response = await share(author, created.id)
    expect(response.status).toBe(422)
    expect(await codeOf(response)).toBe('listing_empty')
  })

  it('outro usuário não liga nem consulta (404)', async () => {
    const id = await teamWorkflow(author)
    expect((await share(reader, id)).status).toBe(404)
    expect((await t.call(`/api/workflows/${id}/community`, { cookie: reader.cookie })).status).toBe(
      404,
    )
    const [listing] = await t.db.select().from(communityListings)
    expect(listing).toBeUndefined()
  })

  it('cópia vinculada não pode ser compartilhada (409 workflow_linked)', async () => {
    const { listingId } = await sharedListing(author)
    const copy = await importOk(reader, listingId)
    const response = await share(reader, copy.id)
    expect(response.status).toBe(409)
    expect(await codeOf(response)).toBe('workflow_linked')
  })

  it('o resumo do original mostra a listagem', async () => {
    const { id, listingId } = await sharedListing(author)
    const list = await readJson(
      await t.call('/api/workflows', { cookie: author.cookie }),
      listSchema,
    )
    const item = list.items.find((entry) => entry.id === id)
    expect(item?.community).toEqual({ kind: 'source', listingId, shared: true })
  })
})

describe('página Comunidade', () => {
  it('lista só ligadas com original não excluído, com os campos do cartão', async () => {
    const first = await sharedListing(author, 'Primeiro')
    const second = await sharedListing(author, 'Segundo')
    const hidden = await sharedListing(author, 'Desligado')
    await share(author, hidden.id, false)
    await t.call(`/api/workflows/${second.id}`, { method: 'DELETE', cookie: author.cookie })

    const page = await listCommunity(reader)
    expect(page.total).toBe(1)
    expect(page.items[0]).toMatchObject({
      id: first.listingId,
      name: 'Primeiro',
      author: { name: 'Autora' },
      starCount: 0,
      copyCount: 0,
      agentCount: 2,
      skillCount: 1,
      starredByMe: false,
      mine: false,
      myCopyId: null,
    })
    expect(page.items[0]?.thumbnail?.nodes.length).toBe(3)
    expect((await listCommunity(author)).items[0]?.mine).toBe(true)
  })

  it('ordena por estrelas e por recentes, e busca por nome', async () => {
    const old = await sharedListing(author, 'Antigo popular')
    const recent = await sharedListing(author, 'Novo')
    await star(reader, old.listingId)

    const byStars = await listCommunity(reader)
    expect(byStars.items.map((item) => item.id)).toEqual([old.listingId, recent.listingId])
    const byRecent = await listCommunity(reader, '?sort=recent')
    expect(byRecent.items.map((item) => item.id)).toEqual([recent.listingId, old.listingId])
    const found = await listCommunity(reader, '?q=popular')
    expect(found.items.map((item) => item.id)).toEqual([old.listingId])
  })

  it('detalhe traz agentes com papel e skills, sem instruções', async () => {
    const { listingId } = await sharedListing(author)
    const response = await t.call(`/api/community/${listingId}`, { cookie: reader.cookie })
    expect(response.status).toBe(200)
    const body: unknown = await response.json()
    const detail = communityListingDetailSchema.parse(body)
    expect(detail.agents).toEqual([
      expect.objectContaining({ name: 'Líder', role: 'orchestrator' }),
      expect.objectContaining({ name: 'Operário', role: 'subagent' }),
    ])
    expect(detail.skills.map((skill) => skill.name)).toEqual(['Testar'])
    expect(detail.delegationCount).toBe(1)
    expect(JSON.stringify(body)).not.toContain('instructions')
  })

  it('listagem inexistente é 404', async () => {
    const response = await t.call(`/api/community/${crypto.randomUUID()}`, {
      cookie: reader.cookie,
    })
    expect(response.status).toBe(404)
  })

  it('sem sessão é 401', async () => {
    expect((await t.call('/api/community')).status).toBe(401)
  })
})

describe('estrelas', () => {
  it('dar e tirar é idempotente e conta na listagem', async () => {
    const { listingId } = await sharedListing(author)
    const third = await createUser(t)
    const first = communityStarResultSchema.parse(await (await star(reader, listingId)).json())
    expect(first).toEqual({ starred: true, starCount: 1 })
    const again = communityStarResultSchema.parse(await (await star(reader, listingId)).json())
    expect(again).toEqual({ starred: true, starCount: 1 })
    await star(third, listingId)
    expect((await listCommunity(reader)).items[0]).toMatchObject({
      starCount: 2,
      starredByMe: true,
    })

    const off = communityStarResultSchema.parse(
      await (await star(reader, listingId, 'DELETE')).json(),
    )
    expect(off).toEqual({ starred: false, starCount: 1 })
    const offAgain = communityStarResultSchema.parse(
      await (await star(reader, listingId, 'DELETE')).json(),
    )
    expect(offAgain).toEqual({ starred: false, starCount: 1 })
  })

  it('dono não dá estrela no próprio (409 own_listing)', async () => {
    const { listingId } = await sharedListing(author)
    const response = await star(author, listingId)
    expect(response.status).toBe(409)
    expect(await codeOf(response)).toBe('own_listing')
  })

  it('listagem desligada responde 404', async () => {
    const { id, listingId } = await sharedListing(author)
    await share(author, id, false)
    expect((await star(reader, listingId)).status).toBe(404)
    expect((await star(reader, listingId, 'DELETE')).status).toBe(404)
  })

  it('conta excluída leva as estrelas dela', async () => {
    const { listingId } = await sharedListing(author)
    await star(reader, listingId)
    await t.call('/api/auth/delete-user', {
      cookie: reader.cookie,
      json: { password: reader.password },
    })
    const link = t.mailer.lastTo(reader.email, 'delete-account')?.link ?? ''
    const deleted = await t.call('/api/auth/delete-user', {
      cookie: reader.cookie,
      json: { token: new URL(link).searchParams.get('excluir') },
    })
    expect(deleted.status).toBe(200)
    const [listing] = await t.db
      .select()
      .from(communityListings)
      .where(eq(communityListings.id, listingId))
    expect(listing?.starCount).toBe(0)
  })
})

describe('importar', () => {
  it('cria a cópia vinculada no projeto escolhido', async () => {
    const { listingId } = await sharedListing(author)
    const project = await t.call('/api/projects', { cookie: reader.cookie, json: { name: 'Meu' } })
    const projectId = z.object({ id: z.string() }).parse(await project.json()).id
    const copy = await importOk(reader, listingId, { projectId })
    expect(copy).toMatchObject({
      projectId,
      agentCount: 2,
      community: { kind: 'copy', listingId, following: true },
    })
    const document = await readDocument(reader, copy.id)
    expect(document.document.id).toBe(copy.id)
    const listed = await listCommunity(reader)
    expect(listed.items[0]).toMatchObject({ copyCount: 1, myCopyId: copy.id })
  })

  it('projeto de outro usuário responde 404', async () => {
    const { listingId } = await sharedListing(author)
    const project = await t.call('/api/projects', { cookie: author.cookie, json: { name: 'Dela' } })
    const projectId = z.object({ id: z.string() }).parse(await project.json()).id
    const response = await importListing(reader, listingId, { projectId })
    expect(response.status).toBe(404)
    expect(await rowCount(reader)).toBe(0)
  })

  it('importar duas vezes responde 409 com o id da cópia; depois de desvincular pode', async () => {
    const { listingId } = await sharedListing(author)
    const copy = await importOk(reader, listingId)
    const again = await importListing(reader, listingId)
    expect(again.status).toBe(409)
    const problem = await readJson(again, problemSchema)
    expect(problem).toMatchObject({ code: 'already_imported', workflowId: copy.id })

    const detached = await t.call(`/api/workflows/${copy.id}/detach`, {
      method: 'POST',
      cookie: reader.cookie,
    })
    expect(detached.status).toBe(200)
    expect(workflowSummarySchema.parse(await detached.json()).community).toBeNull()
    await importOk(reader, listingId)
  })

  it('o dono não importa o próprio (409 own_listing)', async () => {
    const { listingId } = await sharedListing(author)
    const response = await importListing(author, listingId)
    expect(response.status).toBe(409)
    expect(await codeOf(response)).toBe('own_listing')
  })

  it('listagem desligada ou inexistente responde 404', async () => {
    const { id, listingId } = await sharedListing(author)
    await share(author, id, false)
    expect((await importListing(reader, listingId)).status).toBe(404)
    expect((await importListing(reader, crypto.randomUUID())).status).toBe(404)
  })

  it('respeita a cota de workflows', async () => {
    const { listingId } = await sharedListing(author)
    const base = await createWorkflow(t, reader)
    const [row] = await t.db.select().from(workflows).where(eq(workflows.id, base.id))
    if (row === undefined) throw new Error('sem linha')
    await t.db
      .insert(workflows)
      .values(Array.from({ length: 199 }, () => ({ ...row, id: crypto.randomUUID() })))
    const response = await importListing(reader, listingId)
    expect(response.status).toBe(409)
    expect(await codeOf(response)).toBe('workflow_limit')
  })

  it('30 importações por hora por usuário (429 com Retry-After)', async () => {
    const limited = createTestApp({ rateLimit: true })
    try {
      const user = await createUser(limited)
      const missing = crypto.randomUUID()
      for (let index = 0; index < 30; index += 1) {
        expect((await importListing(user, missing, {}, limited)).status).toBe(404)
      }
      const blocked = await importListing(user, missing, {}, limited)
      expect(blocked.status).toBe(429)
      expect(blocked.headers.get('retry-after')).not.toBeNull()
    } finally {
      await limited.close()
    }
  })
})

async function rowCount(user: TestUser): Promise<number> {
  const rows = await t.db.select().from(workflows).where(eq(workflows.ownerId, user.id))
  return rows.length
}

describe('sincronização', () => {
  it('a cópia recebe o documento do original ao ler depois de o dono salvar', async () => {
    const { id, listingId } = await sharedListing(author)
    const copy = await importOk(reader, listingId)
    await renameOriginal(author, id, 'Time renomeado')

    const head = await t.call(`/api/workflows/${copy.id}/head`, { cookie: reader.cookie })
    expect(await head.json()).toMatchObject({ revision: 2, lastEditSource: 'community' })
    const document = await readDocument(reader, copy.id)
    expect(document.document).toMatchObject({ id: copy.id, name: 'Time renomeado' })
    const original = await rowOf(id)
    expect((await rowOf(copy.id))?.sourceRevision).toBe(original?.revision)

    const listed = await readJson(
      await t.call('/api/workflows', { cookie: reader.cookie }),
      listSchema,
    )
    expect(listed.items[0]).toMatchObject({ name: 'Time renomeado', revision: 2 })
  })

  it('a lista sincroniza todas as cópias numa leitura', async () => {
    const { id, listingId } = await sharedListing(author)
    const copy = await importOk(reader, listingId)
    await renameOriginal(author, id, 'Atualizado')
    const listed = await readJson(
      await t.call('/api/workflows', { cookie: reader.cookie }),
      listSchema,
    )
    expect(listed.items.find((item) => item.id === copy.id)?.name).toBe('Atualizado')
  })

  it('congela ao desligar e retoma ao religar', async () => {
    const { id, listingId } = await sharedListing(author)
    const copy = await importOk(reader, listingId)
    await share(author, id, false)
    await renameOriginal(author, id, 'Mudou desligado')

    const frozen = await readDocument(reader, copy.id)
    expect(frozen.document).toMatchObject({ name: 'Time de revisão' })
    expect(frozen.revision).toBe(1)
    const summary = await readJson(
      await t.call('/api/workflows', { cookie: reader.cookie }),
      listSchema,
    )
    expect(summary.items[0]?.community).toEqual({ kind: 'copy', listingId, following: false })

    await share(author, id)
    const resumed = await readDocument(reader, copy.id)
    expect(resumed.document).toMatchObject({ name: 'Mudou desligado' })
  })

  it('original excluído congela; apagado de vez deixa a cópia comum', async () => {
    const { id, listingId } = await sharedListing(author)
    const copy = await importOk(reader, listingId)
    await renameOriginal(author, id, 'Antes de excluir')
    await t.db
      .update(workflows)
      .set({ deletedAt: sql`now()` })
      .where(eq(workflows.id, id))
    expect((await readDocument(reader, copy.id)).document).toMatchObject({
      name: 'Time de revisão',
    })

    await t.db.delete(workflows).where(eq(workflows.id, id))
    const row = await rowOf(copy.id)
    expect(row?.sourceListingId).toBeNull()
    const rename = await t.call(`/api/workflows/${copy.id}`, {
      method: 'PATCH',
      cookie: reader.cookie,
      json: { name: 'Agora é minha' },
    })
    expect(rename.status).toBe(200)
  })
})

describe('cópia vinculada só leitura', () => {
  it('salvar e renomear respondem 409 workflow_linked; mover, duplicar e excluir podem', async () => {
    const { listingId } = await sharedListing(author)
    const copy = await importOk(reader, listingId)
    const document = await readDocument(reader, copy.id)

    const save = await t.call(`/api/workflows/${copy.id}`, {
      method: 'PUT',
      cookie: reader.cookie,
      json: { revision: document.revision, document: document.document },
    })
    expect(save.status).toBe(409)
    expect(await codeOf(save)).toBe('workflow_linked')

    const rename = await t.call(`/api/workflows/${copy.id}`, {
      method: 'PATCH',
      cookie: reader.cookie,
      json: { name: 'Minha' },
    })
    expect(await codeOf(rename)).toBe('workflow_linked')

    const project = await t.call('/api/projects', { cookie: reader.cookie, json: { name: 'P' } })
    const projectId = z.object({ id: z.string() }).parse(await project.json()).id
    const moved = await t.call(`/api/workflows/${copy.id}`, {
      method: 'PATCH',
      cookie: reader.cookie,
      json: { projectId },
    })
    expect(moved.status).toBe(200)

    const duplicate = await t.call(`/api/workflows/${copy.id}/duplicate`, {
      cookie: reader.cookie,
      json: {},
    })
    expect(duplicate.status).toBe(201)
    expect(workflowSummarySchema.parse(await duplicate.json()).community).toBeNull()

    const removed = await t.call(`/api/workflows/${copy.id}`, {
      method: 'DELETE',
      cookie: reader.cookie,
    })
    expect(removed.status).toBe(204)
  })

  it('desvincular torna a cópia editável e para as atualizações', async () => {
    const { id, listingId } = await sharedListing(author)
    const copy = await importOk(reader, listingId)
    const detached = await t.call(`/api/workflows/${copy.id}/detach`, {
      method: 'POST',
      cookie: reader.cookie,
    })
    expect(detached.status).toBe(200)
    await renameOriginal(author, id, 'Depois do desvínculo')
    const document = await readDocument(reader, copy.id)
    expect(document.document).toMatchObject({ name: 'Time de revisão' })
    const save = await t.call(`/api/workflows/${copy.id}`, {
      method: 'PUT',
      cookie: reader.cookie,
      json: { revision: document.revision, document: document.document },
    })
    expect(save.status).toBe(200)
  })

  it('restaurar uma cópia excluída quando já existe outra vinculada a deixa comum', async () => {
    const { listingId } = await sharedListing(author)
    const first = await importOk(reader, listingId)
    await t.call(`/api/workflows/${first.id}`, { method: 'DELETE', cookie: reader.cookie })
    await importOk(reader, listingId)
    const restored = await t.call(`/api/workflows/${first.id}/restore`, {
      method: 'POST',
      cookie: reader.cookie,
    })
    expect(restored.status).toBe(200)
    expect(workflowSummarySchema.parse(await restored.json()).community).toBeNull()
  })
})
