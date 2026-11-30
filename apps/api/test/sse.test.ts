import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { createTestApp, createUser, createWorkflow, type TestApp, type TestUser } from './helpers'
import { teamWorkspace } from './workspaces'

const t = createTestApp()
let owner: TestUser
beforeEach(async () => {
  await t.reset()
  owner = await createUser(t)
})
afterAll(() => t.close())

interface SseFrame {
  event: string
  data: string
}

function frameReader(response: Response) {
  const reader: ReadableStreamDefaultReader<Uint8Array> | undefined = response.body?.getReader()
  if (reader === undefined) throw new Error('Resposta sem corpo.')
  const decoder = new TextDecoder()
  let buffer = ''
  return {
    async next(): Promise<SseFrame> {
      for (;;) {
        const boundary = buffer.indexOf('\n\n')
        if (boundary >= 0) {
          const raw = buffer.slice(0, boundary)
          buffer = buffer.slice(boundary + 2)
          const event = /^event: (.*)$/m.exec(raw)?.[1]
          const data = /^data: (.*)$/m.exec(raw)?.[1]
          if (event !== undefined && data !== undefined) return { event, data }
          continue
        }
        const chunk = await reader.read()
        if (chunk.done) throw new Error('Fluxo encerrado.')
        buffer += decoder.decode(chunk.value, { stream: true })
      }
    },
    cancel: () => reader.cancel(),
  }
}

async function openStream(app: TestApp, id: string, user: TestUser) {
  const response = await app.call(`/api/workflows/${id}/events`, { cookie: user.cookie })
  return { response, frames: frameReader(response) }
}

describe('eventos em tempo real do workflow (SSE)', () => {
  it('abre como text/event-stream e começa com a revisão atual', async () => {
    const created = await createWorkflow(t, owner)
    const { response, frames } = await openStream(t, created.id, owner)
    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toContain('text/event-stream')
    const ready = await frames.next()
    expect(ready.event).toBe('ready')
    expect(JSON.parse(ready.data)).toMatchObject({ revision: 1 })
    await frames.cancel()
  })

  it('o PUT publica updated com revisão, origem e clientId', async () => {
    const created = await createWorkflow(t, owner)
    const { frames } = await openStream(t, created.id, owner)
    await frames.next()
    await t.call(`/api/workflows/${created.id}`, {
      method: 'PUT',
      cookie: owner.cookie,
      headers: { 'x-agentis-client': 'aba-42' },
      json: { revision: 1, document: { ...teamWorkspace('Novo'), id: created.id } },
    })
    const event = await frames.next()
    expect(event.event).toBe('updated')
    expect(JSON.parse(event.data)).toMatchObject({ revision: 2, source: 'web', clientId: 'aba-42' })
    await frames.cancel()
  })

  it('uma escrita via mutateWorkflow (como o MCP fará) publica source mcp', async () => {
    const created = await createWorkflow(t, owner)
    const { frames } = await openStream(t, created.id, owner)
    await frames.next()
    const outcome = await t.services.workflows.mutateWorkflow(
      owner.id,
      created.id,
      1,
      (ws) => ({ ok: true as const, value: { ...ws, name: 'Pela IA' } }),
      { source: 'mcp', clientName: 'claude-code' },
    )
    expect(outcome.ok).toBe(true)
    const event = await frames.next()
    expect(JSON.parse(event.data)).toMatchObject({
      revision: 2,
      source: 'mcp',
      clientName: 'claude-code',
    })
    await frames.cancel()
  })

  it('mutateWorkflow respeita a revisão esperada', async () => {
    const created = await createWorkflow(t, owner)
    await expect(
      t.services.workflows.mutateWorkflow(
        owner.id,
        created.id,
        99,
        (ws) => ({ ok: true as const, value: ws }),
        { source: 'mcp' },
      ),
    ).rejects.toMatchObject({ code: 'revision_conflict' })
  })

  it('excluir o workflow publica deleted', async () => {
    const created = await createWorkflow(t, owner)
    const { frames } = await openStream(t, created.id, owner)
    await frames.next()
    await t.call(`/api/workflows/${created.id}`, { method: 'DELETE', cookie: owner.cookie })
    expect((await frames.next()).event).toBe('deleted')
    await frames.cancel()
  })

  it('outro usuário recebe 404 e não escuta nada', async () => {
    const created = await createWorkflow(t, owner)
    const intruder = await createUser(t)
    const response = await t.call(`/api/workflows/${created.id}/events`, {
      cookie: intruder.cookie,
    })
    expect(response.status).toBe(404)
  })

  it('limita a 5 conexões abertas por usuário', async () => {
    const created = await createWorkflow(t, owner)
    const open = []
    for (let index = 0; index < 5; index += 1) open.push(await openStream(t, created.id, owner))
    const sixth = await t.call(`/api/workflows/${created.id}/events`, { cookie: owner.cookie })
    expect(sixth.status).toBe(429)
    expect(sixth.headers.get('retry-after')).not.toBeNull()
    await Promise.all(open.map((stream) => stream.frames.cancel()))
  })

  it('encerra as conexões do usuário quando a conta é excluída', async () => {
    const created = await createWorkflow(t, owner)
    const { frames } = await openStream(t, created.id, owner)
    await frames.next()
    t.services.events.closeUser(owner.id)
    await expect(frames.next()).rejects.toThrow()
  })
})
