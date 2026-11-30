import { readFileSync } from 'node:fs'
import { sql } from 'drizzle-orm'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { z } from 'zod'
import { workflows } from '../src/db/schema'
import {
  createTestApp,
  createUser,
  createWorkflow,
  detailSchema,
  listSchema,
  problemSchema,
  readJson,
  saveResultSchema,
  summarySchema,
  type TestUser,
} from './helpers'
import { teamWorkspace } from './workspaces'

const t = createTestApp()
let user: TestUser
beforeEach(async () => {
  await t.reset()
  user = await createUser(t)
})
afterAll(() => t.close())

function fixture(name: string): string {
  return readFileSync(
    new URL(`../../../packages/core/src/agent-file/fixtures/${name}`, import.meta.url),
    'utf8',
  )
}

async function problemOf(response: Response) {
  expect(response.headers.get('content-type')).toContain('application/problem+json')
  return readJson(response, problemSchema)
}

describe('criar e ler', () => {
  it('cria um workflow vazio com nome padrão', async () => {
    const response = await t.call('/api/workflows', { cookie: user.cookie, json: {} })
    expect(response.status).toBe(201)
    const detail = await readJson(response, detailSchema)
    expect(detail.revision).toBe(1)
    expect(detail.document).toMatchObject({ id: detail.id, name: 'Novo workflow', agents: [] })
  })

  it('cria o workflow de exemplo com conteúdo e miniatura', async () => {
    const detail = await createWorkflow(t, user, { example: true })
    const list = await readJson(await t.call('/api/workflows', { cookie: user.cookie }), listSchema)
    const [item] = list.items
    expect(item?.id).toBe(detail.id)
    expect(item?.agentCount).toBeGreaterThan(0)
    expect(item?.skillCount).toBeGreaterThan(0)
    expect(item?.thumbnail?.nodes.length).toBe((item?.agentCount ?? 0) + (item?.skillCount ?? 0))
  })

  it('lê o documento e a revisão pelo id e pelo /head', async () => {
    const created = await createWorkflow(t, user, { name: 'Fluxo A' })
    const detail = await readJson(
      await t.call(`/api/workflows/${created.id}`, { cookie: user.cookie }),
      detailSchema,
    )
    expect(detail.document).toEqual(created.document)
    const head = await readJson(
      await t.call(`/api/workflows/${created.id}/head`, { cookie: user.cookie }),
      z.object({ revision: z.number(), updatedAt: z.string(), lastEditSource: z.string() }),
    )
    expect(head).toEqual({ revision: 1, updatedAt: created.updatedAt, lastEditSource: 'web' })
  })

  it('ignora ownerId e id enviados no corpo', async () => {
    const other = await createUser(t)
    const response = await t.call('/api/workflows', {
      cookie: user.cookie,
      json: { name: 'Meu', ownerId: other.id, id: '00000000-0000-4000-8000-000000000000' },
    })
    expect(response.status).toBe(201)
    const detail = await readJson(response, detailSchema)
    expect(detail.id).not.toBe('00000000-0000-4000-8000-000000000000')
    const mine = await readJson(await t.call('/api/workflows', { cookie: user.cookie }), listSchema)
    const theirs = await readJson(
      await t.call('/api/workflows', { cookie: other.cookie }),
      listSchema,
    )
    expect(mine.total).toBe(1)
    expect(theirs.total).toBe(0)
  })

  it('rejeita nome vazio com 422 e erro por campo', async () => {
    const response = await t.call('/api/workflows', { cookie: user.cookie, json: { name: '   ' } })
    expect(response.status).toBe(422)
    const problem = await problemOf(response)
    expect(problem.code).toBe('validation_failed')
    expect(problem.errors?.[0]?.field).toBe('name')
  })

  it('devolve 422 para id que não é uuid e 404 para uuid inexistente', async () => {
    expect((await t.call('/api/workflows/abc', { cookie: user.cookie })).status).toBe(422)
    const missing = await t.call('/api/workflows/00000000-0000-4000-8000-000000000000', {
      cookie: user.cookie,
    })
    expect(missing.status).toBe(404)
  })

  it('para de criar ao chegar em 200 workflows', async () => {
    await t.db.execute(sql`
      insert into workflows (id, owner_id, name, document, document_version, size_bytes)
      select gen_random_uuid(), ${user.id}, 'W' || n, '{}'::jsonb, 2, 2 from generate_series(1, 200) n
    `)
    const response = await t.call('/api/workflows', { cookie: user.cookie, json: {} })
    expect(response.status).toBe(409)
    expect((await problemOf(response)).code).toBe('workflow_limit')
  })
})

describe('salvar com controle de revisão', () => {
  it('salva, sobe a revisão e atualiza nome, contagens e miniatura', async () => {
    const created = await createWorkflow(t, user, { name: 'Antes' })
    const team = { ...teamWorkspace('Depois'), id: created.id }
    const response = await t.call(`/api/workflows/${created.id}`, {
      method: 'PUT',
      cookie: user.cookie,
      json: { revision: 1, document: team },
    })
    expect(response.status).toBe(200)
    const saved = await readJson(response, saveResultSchema)
    expect(saved.revision).toBe(2)
    expect(saved.summary).toMatchObject({
      name: 'Depois',
      agentCount: 2,
      skillCount: 1,
      linkCount: 1,
      delegationCount: 1,
      revision: 2,
      lastEditSource: 'web',
    })
    expect(saved.summary.thumbnail?.edges).toHaveLength(2)
    const detail = await readJson(
      await t.call(`/api/workflows/${created.id}`, { cookie: user.cookie }),
      detailSchema,
    )
    expect(detail.revision).toBe(2)
    expect(detail.document).toMatchObject({ name: 'Depois' })
  })

  it('responde 409 com a revisão atual quando a revisão está velha e não grava', async () => {
    const created = await createWorkflow(t, user, { name: 'Original' })
    const doc = (name: string) => ({ ...teamWorkspace(name), id: created.id })
    const save = (revision: number, name: string) =>
      t.call(`/api/workflows/${created.id}`, {
        method: 'PUT',
        cookie: user.cookie,
        json: { revision, document: doc(name) },
      })
    expect((await save(1, 'Aba 1')).status).toBe(200)
    const stale = await save(1, 'Aba 2')
    expect(stale.status).toBe(409)
    const problem = await problemOf(stale)
    expect(problem.code).toBe('revision_conflict')
    expect(problem.current?.revision).toBe(2)
    const detail = await readJson(
      await t.call(`/api/workflows/${created.id}`, { cookie: user.cookie }),
      detailSchema,
    )
    expect(detail.document).toMatchObject({ name: 'Aba 1' })
  })

  it('duas abas salvando juntas: só uma vence', async () => {
    const created = await createWorkflow(t, user)
    const save = (name: string) =>
      t.call(`/api/workflows/${created.id}`, {
        method: 'PUT',
        cookie: user.cookie,
        json: { revision: 1, document: { ...teamWorkspace(name), id: created.id } },
      })
    const statuses = (await Promise.all([save('A'), save('B')])).map((response) => response.status)
    expect(statuses.sort()).toEqual([200, 409])
  })

  it('devolve o clientId no cabeçalho para o evento em tempo real', async () => {
    const created = await createWorkflow(t, user)
    const seen: unknown[] = []
    t.services.events.subscribe(
      created.id,
      user.id,
      (event) => seen.push(event),
      () => undefined,
    )
    await t.call(`/api/workflows/${created.id}`, {
      method: 'PUT',
      cookie: user.cookie,
      headers: { 'x-agentis-client': 'aba-1' },
      json: { revision: 1, document: { ...teamWorkspace('X'), id: created.id } },
    })
    expect(seen).toEqual([
      {
        type: 'updated',
        data: expect.objectContaining({ revision: 2, source: 'web', clientId: 'aba-1' }) as unknown,
      },
    ])
  })

  it('rejeita documento fora do schema com 422 e não grava nada', async () => {
    const created = await createWorkflow(t, user)
    const broken = { ...teamWorkspace('Quebrado'), id: created.id, agents: [{ id: 'x' }] }
    const response = await t.call(`/api/workflows/${created.id}`, {
      method: 'PUT',
      cookie: user.cookie,
      json: { revision: 1, document: broken },
    })
    expect(response.status).toBe(422)
    const problem = await problemOf(response)
    expect(problem.code).toBe('invalid_document')
    expect(problem.errors?.length).toBeGreaterThan(0)
    const head = await t.call(`/api/workflows/${created.id}/head`, { cookie: user.cookie })
    expect(await head.json()).toMatchObject({ revision: 1 })
  })

  it('rejeita integridade quebrada (ligação órfã) com 422', async () => {
    const created = await createWorkflow(t, user)
    const ws = { ...teamWorkspace('Órfã'), id: created.id }
    const orphan = { ...ws, links: [{ ...ws.links[0], skillId: 'nao-existe' }] }
    const response = await t.call(`/api/workflows/${created.id}`, {
      method: 'PUT',
      cookie: user.cookie,
      json: { revision: 1, document: orphan },
    })
    expect(response.status).toBe(422)
    expect((await problemOf(response)).code).toBe('invalid_document')
  })

  it('rejeita documento cujo id não é o da rota', async () => {
    const created = await createWorkflow(t, user)
    const response = await t.call(`/api/workflows/${created.id}`, {
      method: 'PUT',
      cookie: user.cookie,
      json: { revision: 1, document: teamWorkspace('Outro id') },
    })
    expect(response.status).toBe(422)
    expect((await problemOf(response)).code).toBe('document_id_mismatch')
  })

  it('rejeita corpo maior que 20 MB com 413 antes de ler o JSON', async () => {
    const created = await createWorkflow(t, user)
    const huge = `{"revision":1,"document":{"padding":"${'x'.repeat(21 * 1024 * 1024)}"}}`
    const response = await t.call(`/api/workflows/${created.id}`, {
      method: 'PUT',
      cookie: user.cookie,
      text: huge,
    })
    expect(response.status).toBe(413)
    expect((await problemOf(response)).code).toBe('document_too_large')
  })

  it('rejeita corpo grande demais nas rotas pequenas', async () => {
    const created = await createWorkflow(t, user)
    const response = await t.call(`/api/workflows/${created.id}`, {
      method: 'PATCH',
      cookie: user.cookie,
      json: { description: 'x'.repeat(70 * 1024) },
    })
    expect(response.status).toBe(413)
  })

  it('aceita ou recusa um workflow nos limites da RN-15', async () => {
    const created = await createWorkflow(t, user)
    const base = { ...teamWorkspace('Limites'), id: created.id }
    const tooManyTools = {
      ...base,
      agents: base.agents.map((agent) => ({
        ...agent,
        tools: Array.from({ length: 51 }, (_, i) => `t${i}`),
      })),
    }
    const response = await t.call(`/api/workflows/${created.id}`, {
      method: 'PUT',
      cookie: user.cookie,
      json: { revision: 1, document: tooManyTools },
    })
    expect(response.status).toBe(422)
  })
})

describe('renomear, duplicar, excluir e restaurar', () => {
  it('PATCH renomeia e muda a descrição subindo a revisão', async () => {
    const created = await createWorkflow(t, user, { name: 'Velho' })
    const response = await t.call(`/api/workflows/${created.id}`, {
      method: 'PATCH',
      cookie: user.cookie,
      json: { name: 'Novo', description: 'Descrição', revision: 1 },
    })
    expect(response.status).toBe(200)
    const summary = await readJson(response, summarySchema)
    expect(summary).toMatchObject({ name: 'Novo', description: 'Descrição', revision: 2 })
    const detail = await readJson(
      await t.call(`/api/workflows/${created.id}`, { cookie: user.cookie }),
      detailSchema,
    )
    expect(detail.document).toMatchObject({ name: 'Novo', description: 'Descrição' })
  })

  it('PATCH com revisão velha dá 409 e sem campos dá 422', async () => {
    const created = await createWorkflow(t, user)
    const stale = await t.call(`/api/workflows/${created.id}`, {
      method: 'PATCH',
      cookie: user.cookie,
      json: { name: 'X', revision: 7 },
    })
    expect(stale.status).toBe(409)
    const empty = await t.call(`/api/workflows/${created.id}`, {
      method: 'PATCH',
      cookie: user.cookie,
      json: {},
    })
    expect(empty.status).toBe(422)
  })

  it('duplica com ids novos e nome (cópia)', async () => {
    const created = await createWorkflow(t, user, { name: 'Original', example: true })
    const response = await t.call(`/api/workflows/${created.id}/duplicate`, {
      method: 'POST',
      cookie: user.cookie,
    })
    expect(response.status).toBe(201)
    const copy = await readJson(response, summarySchema)
    expect(copy.name).toBe('Original (cópia)')
    expect(copy.id).not.toBe(created.id)
    const copyDetail = await readJson(
      await t.call(`/api/workflows/${copy.id}`, { cookie: user.cookie }),
      detailSchema,
    )
    const ids = (document: Record<string, unknown>) =>
      z
        .array(z.object({ id: z.string() }))
        .parse(document.agents)
        .map((agent) => agent.id)
    expect(ids(copyDetail.document).some((id) => ids(created.document).includes(id))).toBe(false)
    expect(copy.agentCount).toBe(ids(created.document).length)
  })

  it('duplica com nome informado', async () => {
    const created = await createWorkflow(t, user)
    const response = await t.call(`/api/workflows/${created.id}/duplicate`, {
      cookie: user.cookie,
      json: { name: 'Meu clone' },
    })
    expect((await readJson(response, summarySchema)).name).toBe('Meu clone')
  })

  it('exclui (204), some da lista e do GET, e restaura em até 1 hora', async () => {
    const created = await createWorkflow(t, user, { name: 'Efêmero' })
    const removed = await t.call(`/api/workflows/${created.id}`, {
      method: 'DELETE',
      cookie: user.cookie,
    })
    expect(removed.status).toBe(204)
    expect((await t.call(`/api/workflows/${created.id}`, { cookie: user.cookie })).status).toBe(404)
    const list = await readJson(await t.call('/api/workflows', { cookie: user.cookie }), listSchema)
    expect(list.total).toBe(0)

    const restored = await t.call(`/api/workflows/${created.id}/restore`, {
      method: 'POST',
      cookie: user.cookie,
    })
    expect(restored.status).toBe(200)
    expect((await readJson(restored, summarySchema)).name).toBe('Efêmero')
    expect((await t.call(`/api/workflows/${created.id}`, { cookie: user.cookie })).status).toBe(200)
  })

  it('não restaura depois de 1 hora e limpa as linhas vencidas ao excluir outro', async () => {
    const old = await createWorkflow(t, user, { name: 'Velho' })
    await t.call(`/api/workflows/${old.id}`, { method: 'DELETE', cookie: user.cookie })
    await t.db.execute(sql`update workflows set deleted_at = now() - interval '2 hours'`)
    const late = await t.call(`/api/workflows/${old.id}/restore`, {
      method: 'POST',
      cookie: user.cookie,
    })
    expect(late.status).toBe(404)

    const other = await createWorkflow(t, user, { name: 'Outro' })
    await t.call(`/api/workflows/${other.id}`, { method: 'DELETE', cookie: user.cookie })
    const rows = await t.db.select({ id: workflows.id }).from(workflows)
    expect(rows.map((row) => row.id)).toEqual([other.id])
  })

  it('excluir duas vezes dá 404 e restaurar um workflow ativo dá 404', async () => {
    const created = await createWorkflow(t, user)
    expect(
      (
        await t.call(`/api/workflows/${created.id}/restore`, {
          method: 'POST',
          cookie: user.cookie,
        })
      ).status,
    ).toBe(404)
    await t.call(`/api/workflows/${created.id}`, { method: 'DELETE', cookie: user.cookie })
    expect(
      (await t.call(`/api/workflows/${created.id}`, { method: 'DELETE', cookie: user.cookie }))
        .status,
    ).toBe(404)
  })
})

describe('importar .agent', () => {
  it('importa um arquivo v1 migrando para a versão atual, com id novo', async () => {
    const response = await t.call('/api/workflows/import', {
      cookie: user.cookie,
      text: fixture('v1-completo.agent'),
    })
    expect(response.status).toBe(201)
    const result = await readJson(
      response,
      z.object({ summary: summarySchema, migratedFrom: z.number().optional() }),
    )
    expect(result.migratedFrom).toBe(1)
    expect(result.summary.lastEditSource).toBe('import')
    const original = z
      .object({ workspace: z.object({ id: z.string() }) })
      .parse(JSON.parse(fixture('v1-completo.agent')))
    expect(result.summary.id).not.toBe(original.workspace.id)
    const detail = await readJson(
      await t.call(`/api/workflows/${result.summary.id}`, { cookie: user.cookie }),
      detailSchema,
    )
    expect(detail.document).toMatchObject({ delegations: [] })
    expect(detail.migratedFrom).toBeUndefined()
  })

  it('importa um arquivo v2 com delegações', async () => {
    const response = await t.call('/api/workflows/import', {
      cookie: user.cookie,
      text: fixture('v2-completo.agent'),
    })
    expect(response.status).toBe(201)
    const result = await readJson(response, z.object({ summary: summarySchema }))
    expect(result.summary.delegationCount).toBeGreaterThan(0)
  })

  it.each([
    'invalido-json.agent',
    'invalido-formato.agent',
    'invalido-campos.agent',
    'invalido-ligacao-orfa.agent',
    'invalido-versao-futura.agent',
    'invalido-delegacao-orfa.agent',
    'invalido-delegacao-duplicada.agent',
    'invalido-delegacao-propria.agent',
  ])('recusa %s com 422 e mensagens legíveis, sem gravar', async (name) => {
    const response = await t.call('/api/workflows/import', {
      cookie: user.cookie,
      text: fixture(name),
    })
    expect(response.status).toBe(422)
    const problem = await problemOf(response)
    expect(problem.code).toBe('invalid_agent_file')
    expect(problem.errors?.length).toBeGreaterThan(0)
    expect(problem.errors?.every((error) => error.message.length > 0)).toBe(true)
    const list = await readJson(await t.call('/api/workflows', { cookie: user.cookie }), listSchema)
    expect(list.total).toBe(0)
  })

  it('recusa corpo vazio como arquivo inválido', async () => {
    const response = await t.call('/api/workflows/import', { cookie: user.cookie, text: '' })
    expect(response.status).toBe(422)
    expect((await problemOf(response)).code).toBe('invalid_agent_file')
  })
})

describe('lista, busca, ordem e paginação', () => {
  async function seedNames(names: string[]): Promise<void> {
    for (const name of names) await createWorkflow(t, user, { name })
  }

  it('ordena por nome sem diferenciar maiúsculas, nos dois sentidos', async () => {
    await seedNames(['banana', 'Abacate', 'cereja'])
    const asc = await readJson(
      await t.call('/api/workflows?sort=name&order=asc', { cookie: user.cookie }),
      listSchema,
    )
    expect(asc.items.map((item) => item.name)).toEqual(['Abacate', 'banana', 'cereja'])
    const desc = await readJson(
      await t.call('/api/workflows?sort=name&order=desc', { cookie: user.cookie }),
      listSchema,
    )
    expect(desc.items.map((item) => item.name)).toEqual(['cereja', 'banana', 'Abacate'])
  })

  it('ordena por criação e por atualização (padrão: mais recente primeiro)', async () => {
    await seedNames(['um', 'dois', 'três'])
    const created = await readJson(
      await t.call('/api/workflows?sort=created', { cookie: user.cookie }),
      listSchema,
    )
    expect(created.items.map((item) => item.name)).toEqual(['três', 'dois', 'um'])
    const first = created.items[2]
    await t.call(`/api/workflows/${first?.id ?? ''}`, {
      method: 'PATCH',
      cookie: user.cookie,
      json: { description: 'mexi' },
    })
    const updated = await readJson(
      await t.call('/api/workflows', { cookie: user.cookie }),
      listSchema,
    )
    expect(updated.items[0]?.name).toBe('um')
  })

  it('busca por nome e descrição e trata % e _ como texto', async () => {
    await seedNames(['Alpha_1', 'Alpha%2', 'beta'])
    const search = async (q: string) =>
      (
        await readJson(
          await t.call(`/api/workflows?q=${encodeURIComponent(q)}&sort=name&order=asc`, {
            cookie: user.cookie,
          }),
          listSchema,
        )
      ).items.map((item) => item.name)
    expect((await search('ALPHA')).sort()).toEqual(['Alpha%2', 'Alpha_1'])
    expect(await search('%')).toEqual(['Alpha%2'])
    expect(await search('_')).toEqual(['Alpha_1'])
    expect(await search('inexistente')).toEqual([])
  })

  it('pagina sem repetir nem perder itens e informa o total', async () => {
    await seedNames(['a', 'b', 'c', 'd', 'e'])
    const page = async (offset: number) =>
      readJson(
        await t.call(`/api/workflows?sort=name&order=asc&limit=2&offset=${offset}`, {
          cookie: user.cookie,
        }),
        listSchema,
      )
    const [p1, p2, p3] = [await page(0), await page(2), await page(4)]
    expect(p1.total).toBe(5)
    expect([...p1.items, ...p2.items, ...p3.items].map((item) => item.name)).toEqual([
      'a',
      'b',
      'c',
      'd',
      'e',
    ])
    expect(p3.items).toHaveLength(1)
  })

  it('limita o tamanho da página e valida os parâmetros', async () => {
    expect((await t.call('/api/workflows?limit=101', { cookie: user.cookie })).status).toBe(422)
    expect((await t.call('/api/workflows?offset=-1', { cookie: user.cookie })).status).toBe(422)
    expect((await t.call('/api/workflows?sort=foo', { cookie: user.cookie })).status).toBe(422)
  })
})

describe('cota de armazenamento por usuário', () => {
  const quota = 100 * 1024 * 1024

  async function fillStorage(ownerId: string, bytes: number): Promise<void> {
    await t.db.execute(sql`
      insert into workflows (id, owner_id, name, document, document_version, size_bytes)
      values (gen_random_uuid(), ${ownerId}, 'Cheio', '{}'::jsonb, 2, ${bytes})
    `)
  }

  it('recusa criar, importar e duplicar com 413 quando a cota já está cheia', async () => {
    const created = await createWorkflow(t, user)
    await fillStorage(user.id, quota)
    const create = await t.call('/api/workflows', { cookie: user.cookie, json: {} })
    expect(create.status).toBe(413)
    expect((await problemOf(create)).code).toBe('storage_quota')
    const imported = await t.call('/api/workflows/import', {
      cookie: user.cookie,
      text: fixture('v2-minimo.agent'),
    })
    expect(imported.status).toBe(413)
    const duplicated = await t.call(`/api/workflows/${created.id}/duplicate`, {
      cookie: user.cookie,
      json: {},
    })
    expect(duplicated.status).toBe(413)
  })

  it('recusa salvar um documento que cresce além da cota', async () => {
    const created = await createWorkflow(t, user)
    await fillStorage(user.id, quota - 100)
    const team = { ...teamWorkspace('Maior'), id: created.id }
    const grows = await t.call(`/api/workflows/${created.id}`, {
      method: 'PUT',
      cookie: user.cookie,
      json: { revision: 1, document: team },
    })
    expect(grows.status).toBe(413)
    expect((await problemOf(grows)).code).toBe('storage_quota')
  })

  it('a cota é por usuário: o outro usuário continua criando', async () => {
    await fillStorage(user.id, quota)
    const other = await createUser(t)
    const response = await t.call('/api/workflows', { cookie: other.cookie, json: {} })
    expect(response.status).toBe(201)
  })

  it('workflow excluído não conta, e restaurar além da cota é recusado', async () => {
    const created = await createWorkflow(t, user)
    await t.call(`/api/workflows/${created.id}`, { method: 'DELETE', cookie: user.cookie })
    await fillStorage(user.id, quota)
    const restored = await t.call(`/api/workflows/${created.id}/restore`, {
      method: 'POST',
      cookie: user.cookie,
    })
    expect(restored.status).toBe(413)
  })

  it('a listagem e o /api/config expõem o uso e o limite', async () => {
    await fillStorage(user.id, 1234)
    const list = await t.call('/api/workflows', { cookie: user.cookie })
    const body = z
      .object({ usage: z.object({ bytes: z.number(), limitBytes: z.number() }) })
      .parse(await list.json())
    expect(body.usage).toEqual({ bytes: 1234, limitBytes: quota })
    const config = z
      .object({ limits: z.object({ storageBytesPerUser: z.number() }) })
      .parse(await (await t.call('/api/config')).json())
    expect(config.limits.storageBytesPerUser).toBe(quota)
  })
})
