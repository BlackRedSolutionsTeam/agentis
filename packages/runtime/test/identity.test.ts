import fs from 'node:fs'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { McpClient } from './helpers/mcpClient'
import { SESSION_A, createSandbox, type Sandbox } from './helpers/sandbox'

let box: Sandbox

beforeEach(() => {
  box = createSandbox()
})
afterEach(() => box.cleanup())

describe('identidade', () => {
  it('--agente fora da sessão dá 2', () => {
    const env = box.as(SESSION_A, { AGENTIS_AGENT: 'orquestrador' })
    expect(box.run(['post', 'comecou', '--resumo', 'x', '--agente', 'revisor'], { env }).code).toBe(
      2,
    )
    expect(
      box.run(['post', 'comecou', '--resumo', 'x', '--agente', 'orquestrador'], { env }).code,
    ).toBe(0)
  })

  it('--agente vale para o agente de um despacho aberto na sessão', () => {
    const env = box.as(SESSION_A, { AGENTIS_AGENT: 'orquestrador' })
    expect(box.run(['despacho', 'abrir', 'revisor'], { env }).code).toBe(0)
    expect(box.run(['post', 'comecou', '--resumo', 'x', '--agente', 'revisor'], { env }).code).toBe(
      0,
    )
    expect(box.eventsOf('comecou').at(-1)?.agente).toBe('revisor')
  })

  it('agente no MCP fora dos despachos abertos dá isError', async () => {
    const client = new McpClient(
      box.script,
      box.dir,
      box.as(SESSION_A, { AGENTIS_AGENT: 'orquestrador' }),
    )
    const bad = await client.call('bus_post', { tipo: 'comecou', resumo: 'x', agente: 'revisor' })
    expect(bad.result?.isError).toBe(true)
    const good = await client.call('bus_post', {
      tipo: 'comecou',
      resumo: 'x',
      agente: 'orquestrador',
    })
    expect(good.result?.isError).toBeUndefined()
    await client.close()
  })

  it('AGENTIS_DEPTH forjado não muda a profundidade registrada', () => {
    box.run(['post', 'comecou', '--resumo', 'x'], {
      env: box.as(SESSION_A, { AGENTIS_DEPTH: '0', AGENTIS_AGENT: 'orquestrador' }),
    })
    const session = JSON.parse(
      fs.readFileSync(box.path('.agentis', 'run', 'sessoes', SESSION_A, 'sessao.json'), 'utf8'),
    ) as {
      profundidade: number
    }
    expect(session.profundidade).toBe(1)
  })

  it('AGENTIS_SESSION malformada dá 2 no CLI', () => {
    expect(
      box.run(['post', 'comecou', '--resumo', 'x'], { env: { AGENTIS_SESSION: 'abc' } }).code,
    ).toBe(2)
  })

  it('session-start do Claude grava CLAUDE_ENV_FILE e liga o gancho à sessão do Bash', () => {
    const envFile = box.path('claude-env.sh')
    const start = box.run(['guard', 'claude', 'session-start'], {
      env: { CLAUDE_ENV_FILE: envFile },
      input: JSON.stringify({ session_id: 'abc' }),
    })
    expect(start.code).toBe(0)
    const text = fs.readFileSync(envFile, 'utf8')
    const id = /AGENTIS_SESSION=(s-[a-z2-7]{16})/.exec(text)?.[1]
    expect(id).toBeDefined()
    expect(text).toContain('AGENTIS_TRACE=t-')
    expect(text).toContain('AGENTIS_TOOL=claude')
    box.run(['claim', 'src/a.ts'], { env: { AGENTIS_SESSION: id } })
    const hook = box.run(['guard', 'claude', 'pre-edit'], {
      input: JSON.stringify({
        session_id: 'abc',
        tool_name: 'Edit',
        tool_input: { file_path: 'src/a.ts' },
      }),
    })
    expect(hook.code).toBe(0)
  })
})
