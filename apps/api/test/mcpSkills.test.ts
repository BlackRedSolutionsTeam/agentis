import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client'
import { SkillsClient } from '@modelcontextprotocol/client/ext/skills'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { z } from 'zod'
import {
  createTestApp,
  createUser,
  createWorkflow,
  readJson,
  tokenCreatedSchema,
  type TestUser,
} from './helpers'

const t = createTestApp()
const MCP_URL = 'http://localhost:3000/api/mcp'
const projectSchema = z.looseObject({ id: z.string(), name: z.string() })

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

async function tokenOf(owner: TestUser, scope: 'read' | 'write' = 'read'): Promise<string> {
  const response = await t.call('/api/mcp-tokens', {
    cookie: owner.cookie,
    json: { name: 'Skills', scope, expiresInDays: 30 },
  })
  expect(response.status).toBe(201)
  return (await readJson(response, tokenCreatedSchema)).token
}

function headersOf(token: string, project?: string): Record<string, string> {
  return {
    authorization: `Bearer ${token}`,
    ...(project === undefined ? {} : { 'x-agentis-project': project }),
  }
}

async function skillsOf(token: string, project?: string): Promise<SkillsClient> {
  const client = new Client({ name: 'teste-skills', version: '1.0.0' })
  await client.connect(
    new StreamableHTTPClientTransport(new URL(MCP_URL), {
      requestInit: { headers: headersOf(token, project) },
      fetch: async (url, init) => t.app.fetch(new Request(url, init)),
    }),
  )
  clients.push(client)
  return new SkillsClient(client)
}

async function createProject(owner: TestUser, name: string): Promise<string> {
  const response = await t.call('/api/projects', { cookie: owner.cookie, json: { name } })
  expect(response.status).toBe(201)
  return (await readJson(response, projectSchema)).id
}

async function namesOf(skills: SkillsClient): Promise<string[]> {
  const { skills: entries } = await skills.list()
  return entries.map((entry) => String(entry.frontmatter.name)).sort()
}

describe('workflows como skills do MCP', () => {
  it('sem o header, chama cada workflow de <projeto>-<workflow> e o sem projeto só pelo nome', async () => {
    const vendas = await createProject(user, 'Vendas Brasil')
    await createWorkflow(t, user, { name: 'Atendimento', example: true, projectId: vendas })
    await createWorkflow(t, user, { name: 'Triagem', example: true })
    const skills = await skillsOf(await tokenOf(user))
    expect(skills.supported).toBe(true)
    expect(await namesOf(skills)).toEqual(['triagem', 'vendas-brasil-atendimento'])
  })

  it('com o header, lista só o projeto e chama cada workflow pelo nome', async () => {
    const vendas = await createProject(user, 'Vendas')
    const suporte = await createProject(user, 'Suporte')
    await createWorkflow(t, user, { name: 'Atendimento', example: true, projectId: vendas })
    await createWorkflow(t, user, { name: 'Chamados', example: true, projectId: suporte })
    const token = await tokenOf(user)
    expect(await namesOf(await skillsOf(token, 'Vendas'))).toEqual(['atendimento'])
    expect(await namesOf(await skillsOf(token, suporte))).toEqual(['chamados'])
  })

  it('entrega SKILL.md e os arquivos dos agentes, conferidos pelo digest', async () => {
    await createWorkflow(t, user, { name: 'Time', example: true })
    const skills = await skillsOf(await tokenOf(user))
    const [entry] = (await skills.list()).skills
    expect(entry).toBeDefined()
    if (entry === undefined) return
    const main = await skills.read(entry)
    expect(main.verified).toBe(true)
    expect(main.frontmatter?.name).toBe('time')
    expect(main.body).toContain('## Agentes')
    const resources = entry.resources === 'dynamic' ? [] : entry.resources
    const agentFile = resources.find((file) => file.uri.includes('/agents/'))
    expect(agentFile).toBeDefined()
    if (agentFile === undefined) return
    expect((await skills.read(entry, agentFile.uri)).verified).toBe(true)
  })

  it('não lista workflow sem agentes', async () => {
    await createWorkflow(t, user, { name: 'Vazio' })
    expect(await namesOf(await skillsOf(await tokenOf(user)))).toEqual([])
  })

  it('não mostra workflows de outra conta', async () => {
    const other = await createUser(t)
    await createWorkflow(t, other, { name: 'Segredo', example: true })
    const skills = await skillsOf(await tokenOf(user))
    expect(await namesOf(skills)).toEqual([])
    await expect(skills.get('skill://segredo/SKILL.md')).rejects.toThrow()
  })

  it('projeto de outra conta no header responde 404', async () => {
    const other = await createUser(t)
    const foreign = await createProject(other, 'Alheio')
    const token = await tokenOf(user)
    for (const project of [foreign, 'Alheio', 'inexistente']) {
      const response = await t.app.fetch(
        new Request(MCP_URL, {
          method: 'POST',
          headers: {
            ...headersOf(token, project),
            'content-type': 'application/json',
            accept: 'application/json, text/event-stream',
          },
          body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'server/discover', params: {} }),
        }),
      )
      expect(response.status).toBe(404)
    }
  })
})
