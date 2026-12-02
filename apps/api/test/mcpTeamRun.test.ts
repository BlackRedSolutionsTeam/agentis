import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client'
import { SkillsClient } from '@modelcontextprotocol/client/ext/skills'
import { afterAll, beforeEach, describe, expect, it } from 'vitest'
import { z } from 'zod'
import {
  createTestApp,
  createUser,
  createWorkflow,
  detailSchema,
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

async function tokenOf(owner: TestUser, scope: 'read' | 'write' = 'write'): Promise<string> {
  const response = await t.call('/api/mcp-tokens', {
    cookie: owner.cookie,
    json: { name: 'Time', scope, expiresInDays: 30 },
  })
  expect(response.status).toBe(201)
  return (await readJson(response, tokenCreatedSchema)).token
}

async function connect(token: string, project?: string): Promise<Client> {
  const client = new Client({ name: 'teste-time', version: '1.0.0' })
  await client.connect(
    new StreamableHTTPClientTransport(new URL(MCP_URL), {
      requestInit: {
        headers: {
          authorization: `Bearer ${token}`,
          ...(project === undefined ? {} : { 'x-agentis-project': project }),
        },
      },
      fetch: async (url, init) => t.app.fetch(new Request(url, init)),
    }),
  )
  clients.push(client)
  return client
}

async function writer(owner: TestUser = user, project?: string): Promise<Client> {
  return connect(await tokenOf(owner), project)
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

async function callOk(
  client: Client,
  name: string,
  args: Record<string, unknown>,
): Promise<Record<string, unknown>> {
  const reply = await call(client, name, args)
  if (reply.isError) throw new Error(`${name} falhou: ${reply.text}`)
  return reply.data
}

const CHECKLIST = '- nomes claros\n- testes cobrindo o caso'

const STAGED_TEAM = [
  {
    op: 'create_agent',
    ref: 'orq',
    name: 'Orquestrador',
    description: 'Coordena a revisão.',
    instructions: 'Divida o PR entre os revisores.',
  },
  {
    op: 'create_agent',
    ref: 'est',
    name: 'Revisor de estilo',
    description: 'Revisa estilo.',
    instructions: 'Revise nomes e formatação.',
    model: 'sonnet',
  },
  {
    op: 'create_agent',
    ref: 'seg',
    name: 'Revisor de segurança',
    description: 'Revisa segurança.',
    instructions: 'Procure falhas de segurança.',
  },
  {
    op: 'create_agent',
    ref: 'juiz',
    name: 'Juiz',
    description: 'Julga as revisões.',
    instructions: 'Descarte achados fracos.',
    model: 'opus',
  },
  {
    op: 'create_agent',
    ref: 'rel',
    name: 'Relator',
    description: 'Escreve o relatório.',
    instructions: 'Escreva o relatório final.',
  },
  {
    op: 'create_skill',
    ref: 'cr',
    name: 'Revisão de código',
    description: 'Use ao revisar diffs.',
    instructions: '## Passos\n1. Leia o diff.',
    files: [{ path: 'references/checklist.md', content: CHECKLIST }],
  },
  { op: 'delegate', from: '$orq', to: '$est', step: 1 },
  { op: 'delegate', from: '$orq', to: '$seg', step: 1 },
  { op: 'delegate', from: '$orq', to: '$juiz', step: 2 },
  { op: 'delegate', from: '$orq', to: '$rel', step: 3 },
  { op: 'link_skill', agent: '$est', skill: '$cr' },
  { op: 'link_skill', agent: '$seg', skill: '$cr' },
]

async function stagedTeam(client: Client, name = 'Revisão de PR'): Promise<string> {
  const created = await callOk(client, 'create_workflow', { name })
  const workflowId = z.object({ id: z.string() }).parse(created.workflow).id
  await callOk(client, 'apply_ops', { workflowId, ops: STAGED_TEAM })
  return workflowId
}

const planSchema = z.looseObject({
  entry: z.string().nullable(),
  stages: z.array(
    z.object({ step: z.number(), agents: z.array(z.looseObject({ slug: z.string() })) }),
  ),
  onDemand: z.array(z.unknown()),
  markdown: z.string(),
})

const bundleSchema = z.looseObject({
  agent: z.looseObject({ slug: z.string(), role: z.string() }),
  skills: z.array(
    z.looseObject({
      slug: z.string(),
      files: z.array(z.looseObject({ path: z.string(), content: z.string().optional() })),
    }),
  ),
  missingFiles: z.array(z.string()),
  prompt: z.string(),
  chars: z.number(),
})

describe('time com etapas pelo MCP', () => {
  it('plano, bundle e a skill exportada contam a mesma história', async () => {
    const client = await writer()
    const workflowId = await stagedTeam(client)

    const plan = planSchema.parse(await callOk(client, 'get_run_plan', { workflowId }))
    expect(plan.entry).toBe('orquestrador')
    expect(plan.stages.map((stage) => stage.step)).toEqual([1, 2, 3])
    expect(plan.stages.map((stage) => stage.agents.map((agent) => agent.slug))).toEqual([
      ['revisor-de-estilo', 'revisor-de-seguranca'],
      ['juiz'],
      ['relator'],
    ])
    expect(plan.onDemand).toEqual([])
    expect(plan.markdown).toContain('revisor-de-estilo')

    const bundle = bundleSchema.parse(
      await callOk(client, 'get_agent_bundle', {
        workflowId,
        agent: 'revisor-de-estilo',
        files: ['revisao-de-codigo/references/checklist.md', 'nao-existe.md'],
      }),
    )
    expect(bundle.agent.role).toBe('subagent')
    expect(bundle.skills.map((skill) => skill.slug)).toEqual(['revisao-de-codigo'])
    expect(bundle.skills[0]?.files[0]?.content).toContain(CHECKLIST)
    expect(bundle.missingFiles).toEqual(['nao-existe.md'])
    expect(bundle.prompt).toContain('Revise nomes e formatação.')
    expect(bundle.prompt).toContain('Leia o diff.')
    expect(bundle.prompt).toContain('testes cobrindo o caso')
    expect(bundle.chars).toBe(bundle.prompt.length)

    const index = bundleSchema.parse(
      await callOk(client, 'get_agent_bundle', { workflowId, agent: 'Revisor de estilo' }),
    )
    expect(index.skills[0]?.files[0]?.content).toBeUndefined()

    const withRun = bundleSchema.parse(
      await callOk(client, 'get_agent_bundle', {
        workflowId,
        agent: 'revisor-de-estilo',
        runId: '00000000-0000-4000-8000-000000000042',
      }),
    )
    expect(withRun.prompt).toContain('## Progresso ao vivo')
    expect(withRun.prompt).toContain('00000000-0000-4000-8000-000000000042')

    const missing = await call(client, 'get_agent_bundle', { workflowId, agent: 'fantasma' })
    expect(missing.isError).toBe(true)

    const skills = new SkillsClient(client)
    const [entry] = (await skills.list()).skills
    expect(entry).toBeDefined()
    if (entry === undefined) return
    const main = await skills.read(entry)
    expect(main.body).toContain('get_agent_bundle')
    expect(main.body).toContain(workflowId)
    expect(main.body).toContain('## Plano de execução')
    expect(main.body).toContain('live_report_batch')

    const listed = await callOk(client, 'list_workflows', {})
    const item = z
      .array(z.looseObject({ skillName: z.string().nullable(), skillPublished: z.boolean() }))
      .parse(listed.items)[0]
    expect(item).toMatchObject({ skillName: 'revisao-de-pr', skillPublished: true })
    const single = await callOk(client, 'get_workflow', { workflowId })
    expect(single).toMatchObject({ skillName: 'revisao-de-pr', skillPublished: true })
  })

  it('arquivo grande fica fora do pacote e a skill continua publicada', async () => {
    const client = await writer()
    const workflowId = await stagedTeam(client, 'Pesado')
    await callOk(client, 'update_skill', {
      workflowId,
      skill: 'revisao-de-codigo',
      upsertFiles: [{ path: 'references/grande.md', content: 'x'.repeat(150_000) }],
    })
    const reply = await callOk(client, 'get_workflow', { workflowId })
    expect(reply.skillPublished).toBe(true)
    expect(String(reply.skillNote)).toContain('revisao-de-codigo/references/grande.md')

    const skills = new SkillsClient(client)
    const [entry] = (await skills.list()).skills
    expect(entry).toBeDefined()
    if (entry === undefined) return
    const main = await skills.read(entry)
    expect(main.body).toContain('## Arquivos fora do pacote')
  })

  it('com o cabeçalho de projeto, workflow de fora não é skill e diz por quê', async () => {
    const created = await t.call('/api/projects', { cookie: user.cookie, json: { name: 'Vendas' } })
    expect(created.status).toBe(201)
    const outside = await writer()
    await stagedTeam(outside, 'Fora')
    const scoped = await writer(user, 'Vendas')
    const listed = await callOk(scoped, 'list_workflows', {})
    const [item] = z
      .array(
        z.looseObject({
          skillName: z.string().nullable(),
          skillPublished: z.boolean(),
          skillNote: z.string().nullable(),
        }),
      )
      .parse(listed.items)
    expect(item?.skillName).toBeNull()
    expect(item?.skillPublished).toBe(false)
    expect(item?.skillNote).toContain('X-Agentis-Project')
  })

  it('sub-agente que delega gera o aviso nested-delegation', async () => {
    const client = await writer()
    const workflowId = await stagedTeam(client)
    await callOk(client, 'add_delegation', { workflowId, from: 'juiz', to: 'relator' })
    const problems = await callOk(client, 'list_problems', { workflowId })
    const codes = z
      .array(z.looseObject({ code: z.string() }))
      .parse(problems.issues)
      .map((issue) => issue.code)
    expect(codes).toContain('nested-delegation')
  })
})

describe('leituras mais enxutas', () => {
  it('get_skill escolhe os arquivos e os campos; get_agent escolhe os campos', async () => {
    const client = await writer()
    const workflowId = await stagedTeam(client)
    const fileSchema = z.array(z.looseObject({ path: z.string(), content: z.string().optional() }))

    const small = await callOk(client, 'get_skill', { workflowId, skill: 'revisao-de-codigo' })
    expect(fileSchema.parse(small.fileContents)[0]?.content).toBe(CHECKLIST)

    const index = await callOk(client, 'get_skill', {
      workflowId,
      skill: 'revisao-de-codigo',
      files: 'index',
      fields: ['description'],
    })
    expect(fileSchema.parse(index.fileContents)[0]?.content).toBeUndefined()
    expect(index.instructions).toBeUndefined()
    expect(index.description).toBe('Use ao revisar diffs.')

    const picked = await callOk(client, 'get_skill', {
      workflowId,
      skill: 'revisao-de-codigo',
      files: ['REFERENCES/checklist.md', 'outro.md'],
    })
    expect(fileSchema.parse(picked.fileContents)[0]?.content).toBe(CHECKLIST)
    expect(picked.missingFiles).toEqual(['outro.md'])

    await callOk(client, 'update_skill', {
      workflowId,
      skill: 'revisao-de-codigo',
      upsertFiles: [{ path: 'references/longo.md', content: 'y'.repeat(25_000) }],
    })
    const large = await callOk(client, 'get_skill', { workflowId, skill: 'revisao-de-codigo' })
    expect(fileSchema.parse(large.fileContents).every((file) => file.content === undefined)).toBe(
      true,
    )
    const all = await callOk(client, 'get_skill', {
      workflowId,
      skill: 'revisao-de-codigo',
      files: 'all',
    })
    expect(fileSchema.parse(all.fileContents).every((file) => file.content !== undefined)).toBe(
      true,
    )

    const agent = await callOk(client, 'get_agent', {
      workflowId,
      agent: 'juiz',
      fields: ['description'],
    })
    expect(agent.instructions).toBeUndefined()
    expect(agent.description).toBe('Julga as revisões.')
    const full = await callOk(client, 'get_agent', { workflowId, agent: 'juiz' })
    expect(full.instructions).toBe('Descarte achados fracos.')
  })

  it('search_workflow com scope procura só no alvo pedido', async () => {
    const client = await writer()
    const workflowId = await stagedTeam(client)
    const all = await callOk(client, 'search_workflow', { workflowId, text: 'revis' })
    const scoped = await callOk(client, 'search_workflow', {
      workflowId,
      text: 'nomes',
      scope: { kind: 'skill', field: 'file' },
    })
    expect(Number(all.total)).toBeGreaterThan(Number(scoped.total))
    const matches = z
      .array(z.looseObject({ kind: z.string(), field: z.string() }))
      .parse(scoped.matches)
    expect(matches).toEqual([expect.objectContaining({ kind: 'skill', field: 'file' })])
  })
})

describe('apply_ops com dryRun', () => {
  it('lista todos os erros do lote e não grava nada', async () => {
    const client = await writer()
    const workflowId = await stagedTeam(client)
    const before = await callOk(client, 'get_workflow', { workflowId })
    const reply = await callOk(client, 'apply_ops', {
      workflowId,
      dryRun: true,
      ops: [
        { op: 'update_agent', agent: 'fantasma', set: { model: 'opus' } },
        { op: 'update_skill', skill: 'revisao-de-codigo', set: { slug: 'juntar-partes' } },
        { op: 'unlink_skill', agent: 'revisor-de-estilo', skill: 'revisao-de-codigo' },
        { op: 'delegate', from: 'juiz', to: 'outro-fantasma' },
        { op: 'update_workflow', set: { exportOptions: { maxConcurrency: 4 } } },
      ],
    })
    expect(reply.dryRun).toBe(true)
    expect(reply.ok).toBe(false)
    const errors = z.array(z.looseObject({ index: z.number(), op: z.string() })).parse(reply.errors)
    expect(errors.map((error) => error.index)).toEqual([0, 3])
    expect(reply.applied).toBe(3)
    expect(JSON.stringify(reply.notes)).toContain('juntar-partes')
    const after = await callOk(client, 'get_workflow', { workflowId })
    expect(after.revision).toBe(before.revision)

    const clean = await callOk(client, 'apply_ops', {
      workflowId,
      dryRun: true,
      ops: [{ op: 'update_workflow', set: { exportOptions: { maxConcurrency: 4 } } }],
    })
    expect(clean.ok).toBe(true)
    expect(clean.errors).toEqual([])
  })

  it('update_workflow grava inputs e maxConcurrency e o plano mostra', async () => {
    const client = await writer()
    const workflowId = await stagedTeam(client)
    await callOk(client, 'apply_ops', {
      workflowId,
      ops: [
        {
          op: 'update_workflow',
          set: {
            exportOptions: { maxConcurrency: 2 },
            inputs: [{ name: 'pr', description: 'Número do PR.', required: true, example: '123' }],
          },
        },
      ],
    })
    const plan = await callOk(client, 'get_run_plan', { workflowId })
    expect(plan.maxConcurrency).toBe(2)
    expect(plan.inputs).toEqual([
      { name: 'pr', description: 'Número do PR.', required: true, example: '123' },
    ])
  })
})

describe('envio de vários arquivos', () => {
  it('paths devolve um link por arquivo e respeita o limite de 20 por skill', async () => {
    const client = await writer()
    const workflowId = await stagedTeam(client)
    const reply = await callOk(client, 'create_file_upload', {
      workflowId,
      skill: 'revisao-de-codigo',
      paths: ['references/a.md', 'references/checklist.md'],
    })
    const uploads = z
      .array(z.looseObject({ path: z.string(), uploadUrl: z.string(), replaces: z.boolean() }))
      .parse(reply.uploads)
    expect(uploads.map((upload) => [upload.path, upload.replaces])).toEqual([
      ['references/a.md', false],
      ['references/checklist.md', true],
    ])
    const put = await t.app.fetch(
      new Request(uploads[0]?.uploadUrl ?? '', { method: 'PUT', body: '# A' }),
    )
    expect(put.status).toBe(200)

    const both = await call(client, 'create_file_upload', {
      workflowId,
      skill: 'revisao-de-codigo',
      path: 'x.md',
      paths: ['y.md'],
    })
    expect(both.isError).toBe(true)

    const tooMany = await call(client, 'create_file_upload', {
      workflowId,
      skill: 'revisao-de-codigo',
      paths: Array.from({ length: 20 }, (_, index) => `references/n${index}.md`),
    })
    expect(tooMany.isError).toBe(true)
    expect(tooMany.text).toContain('limit of 20')
  })
})

describe('revisões', () => {
  const entrySchema = z.array(
    z.looseObject({ revision: z.number(), source: z.string(), summary: z.string() }),
  )

  it('lista, compara e restaura criando uma revisão nova', async () => {
    const client = await writer()
    const workflowId = await stagedTeam(client)
    await callOk(client, 'delete_agent', { workflowId, agent: 'relator' })
    const listed = await callOk(client, 'list_revisions', { workflowId })
    const items = entrySchema.parse(listed.items)
    expect(items.map((item) => item.revision)).toEqual([3, 2, 1])
    expect(items[0]?.summary).toBe('delete_agent relator')
    expect(items[1]?.summary).toContain('apply_ops: 5 create_agent, 1 create_skill, 4 delegate')
    expect(items[2]?.source).toBe('mcp')

    const diff = await callOk(client, 'diff_revisions', { workflowId, from: 2, to: 3 })
    expect(
      z.looseObject({ agents: z.looseObject({ removed: z.array(z.string()) }) }).parse(diff.diff)
        .agents.removed,
    ).toEqual(['relator'])
    expect(String(diff.summary)).toContain('removed')

    const restored = await callOk(client, 'restore_revision', {
      workflowId,
      revision: 2,
      expectedRevision: 3,
    })
    expect(restored.revision).toBe(4)
    const graph = await callOk(client, 'get_workflow_graph', { workflowId })
    expect(z.array(z.looseObject({ slug: z.string() })).parse(graph.agents)).toHaveLength(5)
    const after = entrySchema.parse((await callOk(client, 'list_revisions', { workflowId })).items)
    expect(after[0]?.summary).toBe('restore of revision 2')

    const gone = await call(client, 'restore_revision', { workflowId, revision: 99 })
    expect(gone.isError).toBe(true)
    expect(gone.text).toContain('list_revisions')
  })

  it('guarda só as 30 últimas e a web grava como Edição no app', async () => {
    const created = await createWorkflow(t, user)
    let revision = created.revision
    for (let index = 0; index < 31; index += 1) {
      const response = await t.call(`/api/workflows/${created.id}`, {
        method: 'PATCH',
        cookie: user.cookie,
        json: { revision, description: `versão ${index}` },
      })
      expect(response.status).toBe(200)
      revision += 1
    }
    const client = await writer()
    const items = entrySchema.parse(
      (await callOk(client, 'list_revisions', { workflowId: created.id })).items,
    )
    expect(items).toHaveLength(30)
    expect(items[0]).toMatchObject({ revision: 32, source: 'web', summary: 'Edição no app' })
    expect(items.at(-1)?.revision).toBe(3)
    const old = await call(client, 'diff_revisions', { workflowId: created.id, from: 1 })
    expect(old.isError).toBe(true)
    expect(old.text).toContain('not kept')
    const document = await t.call(`/api/workflows/${created.id}`, { cookie: user.cookie })
    expect((await readJson(document, detailSchema)).revision).toBe(32)
  })

  it('revisões de outra conta não aparecem nem são restauradas', async () => {
    const owner = await writer()
    const workflowId = await stagedTeam(owner)
    const intruder = await writer(await createUser(t))
    for (const [name, args] of [
      ['list_revisions', {}],
      ['diff_revisions', { from: 1, to: 2 }],
      ['restore_revision', { revision: 1 }],
    ] as const) {
      const reply = await call(intruder, name, { workflowId, ...args })
      expect(reply.isError, name).toBe(true)
      expect(reply.text, name).toContain('Workflow not found')
    }
    const listed = entrySchema.parse((await callOk(owner, 'list_revisions', { workflowId })).items)
    expect(listed).toHaveLength(2)
  })
})

describe('ao vivo com métricas', () => {
  it('live_report lembra de relatar aos poucos quando o agente salta do começo para o fim', async () => {
    const client = await writer()
    const workflowId = await stagedTeam(client)
    const started = await callOk(client, 'live_start', { title: 'Revisão', workflowId })
    const runId = String(started.runId)
    const silent = await call(client, 'live_report', {
      runId,
      agent: 'revisor-de-estilo',
      status: 'working',
    })
    expect(silent.text).toContain('started without progress')
    await callOk(client, 'live_report', {
      runId,
      agent: 'revisor-de-estilo',
      status: 'working',
      progress: 5,
    })
    const jumped = await call(client, 'live_report', {
      runId,
      agent: 'revisor-de-estilo',
      status: 'done',
    })
    expect(jumped.isError).toBe(false)
    expect(jumped.text).toContain('straight to the end')
    const gradual = await call(client, 'live_report_batch', {
      runId,
      reports: [{ agent: 'revisor-de-seguranca', status: 'working', progress: 5 }],
    })
    expect(gradual.text).not.toContain('straight to the end')
    const step = await call(client, 'live_report_batch', {
      runId,
      reports: [{ agent: 'revisor-de-seguranca', status: 'working', progress: 40 }],
    })
    expect(step.text).not.toContain('Send progress')
    expect(step.text).not.toContain('straight to the end')
  })

  it('live_report_batch com metrics e get_run_report com as etapas', async () => {
    const client = await writer()
    const workflowId = await stagedTeam(client)
    const started = await callOk(client, 'live_start', { title: 'Revisão', workflowId })
    const runId = String(started.runId)
    await callOk(client, 'live_report_batch', {
      runId,
      reports: [
        { agent: 'revisor-de-estilo', status: 'working', task: 'Estilo' },
        { agent: 'revisor-de-seguranca', status: 'working', task: 'Segurança' },
      ],
    })
    await callOk(client, 'live_report_batch', {
      runId,
      reports: [
        {
          agent: 'revisor-de-estilo',
          status: 'done',
          metrics: { durationMs: 4000, tokensIn: 100, tokensOut: 20, toolCalls: 3 },
        },
        {
          agent: 'revisor-de-seguranca',
          status: 'done',
          metrics: { durationMs: 6000, tokensIn: 50, tokensOut: 10, toolCalls: 1 },
        },
      ],
    })
    await callOk(client, 'live_report', {
      runId,
      agent: 'juiz',
      status: 'done',
      metrics: { durationMs: 2000 },
    })
    const unknown = await call(client, 'live_report_batch', {
      runId,
      reports: [{ agent: 'fantasma', status: 'working' }],
    })
    expect(unknown.isError).toBe(true)
    await callOk(client, 'live_finish', { runId, status: 'done', summary: 'ok' })

    const report = await callOk(client, 'get_run_report', { runId })
    expect(report.totals).toEqual({ tokensIn: 150, tokensOut: 30, toolCalls: 4 })
    expect(report.criticalPath).toEqual({
      agents: ['revisor-de-seguranca', 'juiz'],
      durationMs: 8000,
    })
    const stages = z.array(z.looseObject({ step: z.number().nullable() })).parse(report.stages)
    expect(stages.map((stage) => stage.step)).toEqual(expect.arrayContaining([1, 2]))

    const live = await t.call('/api/live', { cookie: user.cookie })
    const body = z
      .object({
        runs: z.array(
          z.looseObject({
            agents: z.array(
              z.looseObject({ key: z.string(), step: z.number().nullable(), metrics: z.unknown() }),
            ),
          }),
        ),
      })
      .parse(await live.json())
    const style = body.runs[0]?.agents.find((agent) => agent.key === 'revisor-de-estilo')
    expect(style?.step).toBe(1)
    expect(style?.metrics).toEqual({ durationMs: 4000, tokensIn: 100, tokensOut: 20, toolCalls: 3 })

    const intruder = await writer(await createUser(t))
    const foreign = await call(intruder, 'get_run_report', { runId })
    expect(foreign.isError).toBe(true)
    expect(foreign.text).toContain('not found')
    const foreignBatch = await call(intruder, 'live_report_batch', {
      runId,
      reports: [{ agent: 'juiz', status: 'working' }],
    })
    expect(foreignBatch.isError).toBe(true)
  })

  it('instâncias slug#n: dois juízes juntos, nome, arestas, erro com sugestão e relatório', async () => {
    const client = await writer()
    const workflowId = await stagedTeam(client)
    const tools = await client.listTools()
    for (const name of ['live_start', 'live_report', 'live_report_batch']) {
      const description = tools.tools.find((tool) => tool.name === name)?.description ?? ''
      expect(description).toContain('"agent":"juiz-de-achados#2"')
    }
    const started = await callOk(client, 'live_start', { title: 'Revisão', workflowId })
    const runId = String(started.runId)
    const batch = await callOk(client, 'live_report_batch', {
      runId,
      reports: [
        { agent: 'juiz', status: 'working', task: 'Julga estilo', progress: 10 },
        { agent: 'juiz#2', status: 'working', task: 'Julga segurança', progress: 10 },
      ],
    })
    const agents = z
      .array(z.object({ key: z.string(), name: z.string(), status: z.string() }))
      .parse(batch.agents)
    expect(agents.find((agent) => agent.key === 'juiz#2')).toMatchObject({
      name: 'Juiz #2',
      status: 'working',
    })
    await callOk(client, 'live_report', {
      runId,
      agent: 'Juiz #2',
      status: 'done',
      metrics: { durationMs: 5000, tokensIn: 70 },
    })
    await callOk(client, 'live_report', {
      runId,
      agent: 'juiz',
      status: 'done',
      metrics: { durationMs: 3000 },
    })

    const unknown = await call(client, 'live_report', { runId, agent: 'jui#2', status: 'working' })
    expect(unknown.isError).toBe(true)
    expect(unknown.text).toContain('Did you mean "juiz#2"?')
    expect(unknown.text).toContain('<slug>#<n>')
    const invented = await call(client, 'live_report', { runId, agent: 'agente-1' })
    expect(invented.isError).toBe(true)
    const outOfRange = await call(client, 'live_report', { runId, agent: 'juiz#100' })
    expect(outOfRange.isError).toBe(true)

    const report = await callOk(client, 'get_run_report', { runId })
    const stages = z
      .array(z.object({ step: z.number().nullable(), agents: z.array(z.string()) }))
      .parse(report.stages)
    expect(stages.find((stage) => stage.step === 2)?.agents).toEqual(['juiz', 'juiz#2'])
    expect(z.object({ agents: z.array(z.string()) }).parse(report.criticalPath).agents).toContain(
      'juiz#2',
    )

    const live = await t.call('/api/live', { cookie: user.cookie })
    const body = z
      .object({
        runs: z.array(
          z.looseObject({
            id: z.string(),
            agents: z.array(
              z.looseObject({
                key: z.string(),
                instanceOf: z.string().nullable(),
                step: z.number().nullable(),
              }),
            ),
            edges: z.array(z.object({ from: z.string(), to: z.string() })),
          }),
        ),
      })
      .parse(await live.json())
    const run = body.runs.find((item) => item.id === runId)
    expect(run?.agents.find((agent) => agent.key === 'juiz#2')).toMatchObject({
      instanceOf: 'juiz',
      step: 2,
    })
    expect(run?.agents.find((agent) => agent.key === 'juiz')?.instanceOf).toBeNull()
    expect(run?.edges).toContainEqual({ from: 'orquestrador', to: 'juiz#2' })
  })
})
