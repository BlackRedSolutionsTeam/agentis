import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { z } from 'zod'
import { mcpDownloads } from '../src/db/schema'
import { buildTar } from '../src/mcp-downloads/tar'
import {
  createTestApp,
  createUser,
  createWorkflow,
  problemSchema,
  readJson,
  tokenCreatedSchema,
  type TestUser,
} from './helpers'

const t = createTestApp()
const MCP_URL = 'http://localhost:3000/api/mcp'

let user: TestUser
const clients: Client[] = []

beforeEach(async () => {
  await t.reset()
  user = await createUser(t)
})

afterAll(async () => {
  await Promise.all(clients.map((client) => client.close()))
  await t.close()
})

async function connect(owner: TestUser, scope: 'read' | 'write' = 'write'): Promise<Client> {
  const response = await t.call('/api/mcp-tokens', {
    cookie: owner.cookie,
    json: { name: 'Download', scope, expiresInDays: 30 },
  })
  expect(response.status).toBe(201)
  const { token } = await readJson(response, tokenCreatedSchema)
  const client = new Client({ name: 'teste-download', version: '1.0.0' })
  await client.connect(
    new StreamableHTTPClientTransport(new URL(MCP_URL), {
      requestInit: { headers: { authorization: `Bearer ${token}` } },
      fetch: async (url, init) => t.app.fetch(new Request(url, init)),
    }),
  )
  clients.push(client)
  return client
}

const resultSchema = z.looseObject({
  isError: z.boolean().optional(),
  structuredContent: z.record(z.string(), z.unknown()).optional(),
  content: z.array(z.looseObject({ type: z.string(), text: z.string().optional() })),
})

async function call(client: Client, name: string, args: Record<string, unknown>) {
  const parsed = resultSchema.parse(await client.callTool({ name, arguments: args }))
  return {
    isError: parsed.isError === true,
    text: parsed.content.map((block) => block.text ?? '').join('\n'),
    data: parsed.structuredContent ?? {},
  }
}

async function callOk(client: Client, name: string, args: Record<string, unknown>) {
  const reply = await call(client, name, args)
  if (reply.isError) throw new Error(`${name} falhou: ${reply.text}`)
  return reply.data
}

interface TarRead {
  path: string
  mode: number
  size: number
  content: string
  magic: string
  checksumOk: boolean
}

function field(block: Uint8Array, offset: number, length: number): string {
  const bytes = block.subarray(offset, offset + length)
  const end = bytes.indexOf(0)
  return new TextDecoder().decode(end < 0 ? bytes : bytes.subarray(0, end))
}

function readTar(tar: Uint8Array): TarRead[] {
  expect(tar.length % 512).toBe(0)
  const entries: TarRead[] = []
  let offset = 0
  while (offset + 512 <= tar.length) {
    const block = tar.subarray(offset, offset + 512)
    if (block.every((byte) => byte === 0)) break
    const size = Number.parseInt(field(block, 124, 12), 8)
    const stored = Number.parseInt(field(block, 148, 8).trim(), 8)
    const copy = block.slice()
    copy.fill(0x20, 148, 156)
    const prefix = field(block, 345, 155)
    const name = field(block, 0, 100)
    entries.push({
      path: prefix.length > 0 ? `${prefix}/${name}` : name,
      mode: Number.parseInt(field(block, 100, 8), 8),
      size,
      magic: field(block, 257, 6),
      checksumOk: copy.reduce((sum, byte) => sum + byte, 0) === stored,
      content: new TextDecoder().decode(tar.subarray(offset + 512, offset + 512 + size)),
    })
    offset += 512 + Math.ceil(size / 512) * 512
  }
  expect(tar.subarray(offset).every((byte) => byte === 0)).toBe(true)
  expect(tar.length - offset).toBeGreaterThanOrEqual(1024)
  return entries
}

const downloadSchema = z.object({
  downloadUrl: z.string(),
  expiresAt: z.string(),
  command: z.string(),
  skills: z.array(z.string()),
  files: z.array(z.object({ path: z.string(), bytes: z.number() })),
})

async function fetchDownload(url: string): Promise<Response> {
  return await t.app.fetch(new Request(url))
}

const SCRIPT = '#!/bin/sh\necho "olá"\n'

async function team(client: Client): Promise<string> {
  const created = await createWorkflow(t, user)
  await callOk(client, 'apply_ops', {
    workflowId: created.id,
    ops: [
      {
        op: 'update_workflow',
        set: {
          inputs: [
            { name: 'pr', description: 'PR.', required: true, example: '42' },
            { name: 'repo', description: 'Repo.', required: true, example: 'acme/api' },
          ],
        },
      },
      {
        op: 'create_agent',
        ref: 'dev',
        name: 'Dev',
        slug: 'dev',
        instructions: 'Revise o PR {{pr}} em {{ repo }} até {{prazo}}.',
      },
      { op: 'create_agent', name: 'Solo', slug: 'solo' },
      {
        op: 'create_skill',
        ref: 'build',
        name: 'Build',
        slug: 'build',
        description: 'Compila.',
        instructions: 'Rode scripts/run.sh no PR {{pr}}.',
        files: [
          { path: 'scripts/run.sh', content: SCRIPT },
          { path: 'tools/check.py', content: 'print(1)' },
          { path: 'references/notas.md', content: '# Notas do PR {{pr}}' },
        ],
      },
      { op: 'create_skill', ref: 'deploy', name: 'Deploy', slug: 'deploy', instructions: 'Suba.' },
      { op: 'link_skill', agent: '$dev', skill: '$build' },
      { op: 'link_skill', agent: '$dev', skill: '$deploy' },
    ],
  })
  return created.id
}

describe('get_agent_bundle com vars', () => {
  it('troca os placeholders, acrescenta os parâmetros e avisa o que falta', async () => {
    const client = await connect(user, 'read')
    const writer = await connect(user)
    const workflowId = await team(writer)
    const bundle = await callOk(client, 'get_agent_bundle', {
      workflowId,
      agent: 'dev',
      files: 'all',
      vars: { pr: '123' },
    })
    const prompt = z.string().parse(bundle.prompt)
    expect(prompt).toContain('Revise o PR 123 em {{ repo }} até {{prazo}}.')
    expect(prompt).toContain('Rode scripts/run.sh no PR 123.')
    expect(prompt).toContain('# Notas do PR 123')
    expect(prompt).toContain('## Parâmetros desta execução\n\npr: 123')
    expect(bundle.unresolvedVars).toEqual(['repo', 'prazo'])
    expect(bundle.missingInputs).toEqual(['repo'])

    const plain = await callOk(client, 'get_agent_bundle', { workflowId, agent: 'dev' })
    expect(plain.prompt).not.toContain('Parâmetros desta execução')
    expect(plain.missingInputs).toEqual(['pr', 'repo'])

    const invalid = await call(client, 'get_agent_bundle', {
      workflowId,
      agent: 'dev',
      vars: { '1x': 'a' },
    })
    expect(invalid.isError).toBe(true)
    const tooLong = await call(client, 'get_agent_bundle', {
      workflowId,
      agent: 'dev',
      vars: { pr: 'x'.repeat(2001) },
    })
    expect(tooLong.isError).toBe(true)
  })
})

describe('create_skill_download', () => {
  it('entrega um tar válido da skill, de uso único, com token de leitura', async () => {
    const workflowId = await team(await connect(user))
    const reader = await connect(user, 'read')
    const reply = downloadSchema.parse(
      await callOk(reader, 'create_skill_download', { workflowId, skill: 'build' }),
    )
    expect(reply.downloadUrl.startsWith('http://localhost:3000/api/downloads/agd_')).toBe(true)
    expect(reply.command).toBe(
      `mkdir -p .claude/agentis-skills && curl -sSf '${reply.downloadUrl}' | tar -x -C .claude/agentis-skills`,
    )
    expect(reply.skills).toEqual(['build'])
    expect(reply.files).toEqual([
      { path: 'build/SKILL.md', bytes: expect.any(Number) as number },
      { path: 'build/scripts/run.sh', bytes: new TextEncoder().encode(SCRIPT).length },
      { path: 'build/tools/check.py', bytes: 9 },
      { path: 'build/references/notas.md', bytes: expect.any(Number) as number },
    ])

    const response = await fetchDownload(reply.downloadUrl)
    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toBe('application/x-tar')
    expect(response.headers.get('content-disposition')).toBe('attachment; filename="build.tar"')
    const entries = readTar(new Uint8Array(await response.arrayBuffer()))
    expect(entries.map((entry) => [entry.path, entry.mode.toString(8)])).toEqual([
      ['build/SKILL.md', '644'],
      ['build/scripts/run.sh', '755'],
      ['build/tools/check.py', '755'],
      ['build/references/notas.md', '644'],
    ])
    expect(entries.every((entry) => entry.magic === 'ustar' && entry.checksumOk)).toBe(true)
    expect(entries[0]?.content.startsWith('---\nname: build\ndescription: Compila.\n---\n')).toBe(
      true,
    )
    expect(entries[0]?.content).toContain('Rode scripts/run.sh no PR {{pr}}.')
    expect(entries[1]?.content).toBe(SCRIPT)
    expect(entries.map((entry) => entry.size)).toEqual(reply.files.map((file) => file.bytes))

    const again = await fetchDownload(reply.downloadUrl)
    expect(again.status).toBe(404)
    expect((await readJson(again, problemSchema)).detail).toContain('create_skill_download')
    expect((await fetchDownload('http://localhost:3000/api/downloads/agd_x')).status).toBe(404)
  })

  it('com agente junta todas as skills ligadas a ele', async () => {
    const client = await connect(user)
    const workflowId = await team(client)
    const reply = downloadSchema.parse(
      await callOk(client, 'create_skill_download', { workflowId, agent: 'Dev' }),
    )
    expect(reply.skills).toEqual(['build', 'deploy'])
    const response = await fetchDownload(reply.downloadUrl)
    expect(response.headers.get('content-disposition')).toBe('attachment; filename="dev.tar"')
    const paths = readTar(new Uint8Array(await response.arrayBuffer())).map((entry) => entry.path)
    expect(paths).toEqual([
      'build/SKILL.md',
      'build/scripts/run.sh',
      'build/tools/check.py',
      'build/references/notas.md',
      'deploy/SKILL.md',
    ])

    const empty = await call(client, 'create_skill_download', { workflowId, agent: 'solo' })
    expect(empty.isError).toBe(true)
    const both = await call(client, 'create_skill_download', {
      workflowId,
      agent: 'dev',
      skill: 'build',
    })
    expect(both.isError).toBe(true)
    const none = await call(client, 'create_skill_download', { workflowId })
    expect(none.isError).toBe(true)
    const unknown = await call(client, 'create_skill_download', { workflowId, skill: 'fantasma' })
    expect(unknown.isError).toBe(true)
  })

  it('link vencido não serve e os vencidos são limpos ao criar outro', async () => {
    const client = await connect(user)
    const workflowId = await team(client)
    const reply = downloadSchema.parse(
      await callOk(client, 'create_skill_download', { workflowId, skill: 'deploy' }),
    )
    await t.db.update(mcpDownloads).set({ expiresAt: new Date(Date.now() - 1000) })
    expect((await fetchDownload(reply.downloadUrl)).status).toBe(404)
    await callOk(client, 'create_skill_download', { workflowId, skill: 'deploy' })
    expect(await t.db.$count(mcpDownloads)).toBe(1)
  })

  it('skill de workflow de outro usuário dá not found e não cria link', async () => {
    const workflowId = await team(await connect(user))
    const other = await createUser(t, { email: 'outra@agentis.test' })
    const intruder = await connect(other, 'read')
    const denied = await call(intruder, 'create_skill_download', { workflowId, skill: 'build' })
    expect(denied.isError).toBe(true)
    expect(denied.text).toContain('Workflow not found')
    expect(await t.db.$count(mcpDownloads)).toBe(0)
  })
})

describe('buildTar', () => {
  it('quebra caminho longo em prefixo e nome', () => {
    const path = `${'a'.repeat(60)}/${'b'.repeat(60)}/c.md`
    const [entry] = readTar(buildTar([{ path, content: 'x', mode: 0o644 }], 0))
    expect(entry?.path).toBe(path)
    expect(entry?.content).toBe('x')
    expect(entry?.checksumOk).toBe(true)
  })
})
