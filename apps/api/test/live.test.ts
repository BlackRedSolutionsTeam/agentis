import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client'
import {
  liveEntryEventSchema,
  liveRemovedEventSchema,
  liveRunHeadSchema,
  liveSnapshotSchema,
} from '@agentis/core/contract'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { z } from 'zod'
import { createLiveDemo } from '../src/live/demo'
import {
  createTestApp,
  createUser,
  createWorkflow,
  readJson,
  tokenCreatedSchema,
  type TestUser,
} from './helpers'
import { teamWorkspace } from './workspaces'

const t = createTestApp()
const MCP_URL = 'http://localhost:3000/api/mcp'
const clients: Client[] = []
let user: TestUser

beforeEach(async () => {
  await t.reset()
  user = await createUser(t)
})

afterAll(async () => {
  t.services.liveDemo.stopAll()
  await Promise.all(clients.map((client) => client.close()))
  await t.close()
})

async function connect(owner: TestUser, scope: 'read' | 'write' = 'read'): Promise<Client> {
  const response = await t.call('/api/mcp-tokens', {
    cookie: owner.cookie,
    json: { name: 'Ao vivo', scope, expiresInDays: 30 },
  })
  const { token } = await readJson(response, tokenCreatedSchema)
  const client = new Client({ name: 'teste-ao-vivo', version: '1.0.0' })
  await client.connect(
    new StreamableHTTPClientTransport(new URL(MCP_URL), {
      requestInit: { headers: { authorization: `Bearer ${token}` } },
      fetch: async (url, init) => t.app.fetch(new Request(url, init)),
    }),
  )
  clients.push(client)
  return client
}

const replySchema = z.looseObject({
  isError: z.boolean().optional(),
  structuredContent: z.record(z.string(), z.unknown()).optional(),
  content: z.array(z.looseObject({ text: z.string().optional() })),
})

async function tool(client: Client, name: string, args: Record<string, unknown>) {
  const reply = replySchema.parse(await client.callTool({ name, arguments: args }))
  return {
    isError: reply.isError === true,
    text: reply.content.map((block) => block.text ?? '').join('\n'),
    data: reply.structuredContent ?? {},
  }
}

async function teamWorkflow(owner: TestUser): Promise<string> {
  const created = await createWorkflow(t, owner)
  const saved = await t.call(`/api/workflows/${created.id}`, {
    method: 'PUT',
    cookie: owner.cookie,
    json: { revision: 1, document: { ...teamWorkspace('Time ao vivo'), id: created.id } },
  })
  expect(saved.status).toBe(200)
  return created.id
}

async function snapshot(owner: TestUser) {
  const response = await t.call('/api/live', { cookie: owner.cookie })
  expect(response.status).toBe(200)
  return liveSnapshotSchema.parse(await response.json())
}

function frameReader(response: Response) {
  const reader: ReadableStreamDefaultReader<Uint8Array> | undefined = response.body?.getReader()
  if (reader === undefined) throw new Error('Resposta sem corpo.')
  const decoder = new TextDecoder()
  let buffer = ''
  return {
    async next(): Promise<{ event: string; data: string }> {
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

describe('sala ao vivo', () => {
  it('exige sessão', async () => {
    expect((await t.call('/api/live')).status).toBe(401)
    expect((await t.call('/api/live/events')).status).toBe(401)
    expect((await t.call('/api/live/demo', { method: 'POST' })).status).toBe(401)
  })

  it('a IA abre, relata e conclui pelo MCP, mesmo com token de leitura', async () => {
    const workflowId = await teamWorkflow(user)
    const client = await connect(user, 'read')
    const started = await tool(client, 'live_start', {
      title: 'Revisar o login',
      goal: 'Revisar a tela de login',
      workflowId,
    })
    expect(started.isError).toBe(false)
    const runId = z.string().parse(started.data.runId)
    expect(started.text).toContain('lider, operario')

    const reported = await tool(client, 'live_report', {
      runId,
      agent: 'Operário',
      status: 'working',
      task: 'Lendo o formulário',
      progress: 30,
    })
    expect(reported.isError).toBe(false)

    const unknown = await tool(client, 'live_report', { runId, agent: 'designer' })
    expect(unknown.isError).toBe(true)
    expect(unknown.text).toContain('lider, operario')

    const noted = await tool(client, 'live_report', { runId, note: 'Etapa 1 concluída' })
    expect(noted.isError).toBe(false)
    expect(noted.text).toContain('A note changes no agent')
    expect(noted.text).toContain('operario (working)')

    const both = await tool(client, 'live_report', {
      runId,
      agent: 'lider',
      agents: [{ agent: 'operario', status: 'done' }],
    })
    expect(both.isError).toBe(true)

    const batch = await tool(client, 'live_report', {
      runId,
      agents: [
        { agent: 'lider', status: 'working', task: 'Juntando os achados' },
        { agent: 'operario', status: 'done' },
      ],
    })
    expect(batch.isError).toBe(false)
    expect(batch.text).not.toContain('A note changes no agent')
    expect(batch.data).toMatchObject({
      agents: [
        { key: 'lider', status: 'working' },
        { key: 'operario', status: 'done' },
      ],
    })

    const finished = await tool(client, 'live_finish', {
      runId,
      status: 'done',
      summary: 'Login revisado',
    })
    expect(finished.data).toMatchObject({ status: 'done', progress: 100 })
    expect((await tool(client, 'live_report', { runId, note: 'mais' })).isError).toBe(true)

    const [run] = (await snapshot(user)).runs
    expect(run).toMatchObject({ id: runId, workflowId, status: 'done', summary: 'Login revisado' })
    expect(run?.agents[1]).toMatchObject({
      key: 'operario',
      status: 'done',
      task: 'Lendo o formulário',
    })
    expect(run?.entries.map((entry) => entry.kind)).toEqual([
      'run_started',
      'agent',
      'note',
      'agent',
      'agent',
      'run_finished',
    ])
  })

  it('outro usuário não usa o workflow nem vê ou relata a execução', async () => {
    const workflowId = await teamWorkflow(user)
    const intruder = await createUser(t)
    const intruderClient = await connect(intruder)
    const denied = await tool(intruderClient, 'live_start', { title: 'x', workflowId })
    expect(denied.isError).toBe(true)
    expect(denied.text).toContain('Workflow not found')

    const run = await tool(await connect(user), 'live_start', { title: 'Meu' })
    const runId = z.string().parse(run.data.runId)
    const foreign = await tool(intruderClient, 'live_report', { runId, note: 'oi' })
    expect(foreign.isError).toBe(true)
    expect(foreign.text).toContain('Run not found')
    expect((await snapshot(intruder)).runs).toEqual([])
    expect((await snapshot(user)).runs).toHaveLength(1)
  })

  it('o SSE entrega o retrato e cada passo, só do dono', async () => {
    const response = await t.call('/api/live/events', { cookie: user.cookie })
    expect(response.headers.get('content-type')).toContain('text/event-stream')
    const frames = frameReader(response)
    const ready = await frames.next()
    expect(ready.event).toBe('ready')
    expect(liveSnapshotSchema.parse(JSON.parse(ready.data)).runs).toEqual([])

    const other = await createUser(t)
    t.services.live.start(other.id, {
      title: 'Alheia',
      goal: '',
      workflowId: null,
      clientName: 'x',
      demo: false,
      team: null,
    })
    const mine = t.services.live.start(user.id, {
      title: 'Minha',
      goal: 'Objetivo',
      workflowId: null,
      clientName: 'Claude Code',
      demo: false,
      team: null,
    })
    const head = await frames.next()
    expect(head.event).toBe('run')
    expect(liveRunHeadSchema.parse(JSON.parse(head.data))).toMatchObject({
      id: mine.id,
      title: 'Minha',
    })
    const entry = await frames.next()
    expect(entry.event).toBe('entry')
    expect(liveEntryEventSchema.parse(JSON.parse(entry.data)).entry.kind).toBe('run_started')

    t.services.live.finish(user.id, mine.id, { status: 'cancelled', summary: '' })
    await frames.next()
    await frames.next()
    const cleared = await t.call('/api/live/clear', {
      method: 'POST',
      cookie: user.cookie,
      json: {},
    })
    expect(await cleared.json()).toEqual({ runIds: [mine.id] })
    const removed = await frames.next()
    expect(removed.event).toBe('removed')
    expect(liveRemovedEventSchema.parse(JSON.parse(removed.data)).runIds).toEqual([mine.id])
    await frames.cancel()
  })

  it('fechar a simulação para o roteiro e tira a execução da sala', async () => {
    const response = await t.call('/api/live/demo', {
      method: 'POST',
      cookie: user.cookie,
      json: {},
    })
    const { run } = z.object({ run: z.object({ id: z.string() }) }).parse(await response.json())
    const dismissed = await t.call(`/api/live/${run.id}/dismiss`, {
      method: 'POST',
      cookie: user.cookie,
      json: {},
    })
    expect(dismissed.status).toBe(200)
    expect(await dismissed.json()).toEqual({ runIds: [run.id] })
    expect((await snapshot(user)).runs).toEqual([])
    await new Promise((resolve) => setTimeout(resolve, 1000))
    expect((await snapshot(user)).runs).toEqual([])
  })

  it('a demonstração roda o roteiro até o fim pelo mesmo canal', async () => {
    const response = await t.call('/api/live/demo', {
      method: 'POST',
      cookie: user.cookie,
      json: {},
    })
    expect(response.status).toBe(201)
    const demo = createLiveDemo(t.services.live, [
      { at: 1, report: { agent: 'dev', task: 'Codando', progress: 50 } },
      { at: 2, finish: { status: 'done', summary: 'Pronto' } },
    ])
    const run = demo.start(user.id)
    expect(run).toMatchObject({ demo: true, status: 'running' })
    expect(run.agents).toHaveLength(5)
    await new Promise((resolve) => setTimeout(resolve, 30))
    const stored = (await snapshot(user)).runs.find((item) => item.id === run.id)
    expect(stored).toMatchObject({ status: 'done', summary: 'Pronto' })
    expect(stored?.agents.find((agent) => agent.key === 'dev')?.status).toBe('done')
    demo.stopAll()
  })
})
