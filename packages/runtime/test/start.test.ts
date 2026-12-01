import fs from 'node:fs'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createSandbox, type Sandbox } from './helpers/sandbox'

let box: Sandbox

beforeEach(() => {
  box = createSandbox()
})
afterEach(() => box.cleanup())

interface Simulation {
  ferramenta: string
  bin: string
  args: string[]
  env: Record<string, string>
}

describe('iniciar --simular', () => {
  it('Claude: argv e cópias com caminho absoluto em run/claude', () => {
    const result = box.run([
      'iniciar',
      'orquestrador',
      '--simular',
      '--ferramenta',
      'claude',
      '--json',
    ])
    expect(result.code).toBe(0)
    const body = JSON.parse(result.stdout) as Simulation
    expect(body.bin).toBe('claude')
    expect(body.args).toEqual([
      '--agent',
      'orquestrador',
      '--settings',
      `${box.trusted('claude')}/settings.json`,
      '--mcp-config',
      `${box.trusted('claude')}/mcp.json`,
    ])
    expect(body.env.AGENTIS_SESSION).toMatch(/^s-[a-z2-7]{16}$/)
    expect(body.env.AGENTIS_TRACE).toMatch(/^t-[a-z2-7]{16}$/)
    expect(body.env).toMatchObject({ AGENTIS_AGENT: 'orquestrador', AGENTIS_TOOL: 'claude' })
    const settings = fs.readFileSync(box.trusted('claude', 'settings.json'), 'utf8')
    expect(settings).toContain(box.dir)
    expect(settings).not.toContain('$CLAUDE_PROJECT_DIR')
    expect(JSON.parse(fs.readFileSync(box.trusted('claude', 'mcp.json'), 'utf8'))).toEqual({
      mcpServers: {
        'agentis-bus': { command: 'node', args: [`${box.dir}/.agentis/bin/agentis.mjs`, 'mcp'] },
      },
    })
  })

  it('Codex: argv termina com a menção da skill da raiz', () => {
    const result = box.run([
      'iniciar',
      'orquestrador',
      '--simular',
      '--ferramenta',
      'codex',
      '--json',
    ])
    const body = JSON.parse(result.stdout) as Simulation
    expect(body.bin).toBe('codex')
    expect(body.args.slice(0, 2)).toEqual(['--cd', box.dir])
    expect(body.args.at(-1)).toBe('$agentis-orquestrador')
    expect(body.args.join(' ')).toContain('mcp_servers.agentis-bus.command="node"')
    expect(body.args.join(' ')).not.toContain('network_access')
  })

  it('simular não cria sessão nem processo', () => {
    box.run(['iniciar', 'orquestrador', '--simular'])
    expect(
      fs.existsSync(box.trusted('sessoes')) ? fs.readdirSync(box.trusted('sessoes')) : [],
    ).toHaveLength(0)
  })

  it('raiz inválida dá 2 e Gemini dá 6', () => {
    expect(box.run(['iniciar', 'revisor', '--simular']).code).toBe(2)
    expect(box.run(['iniciar', 'orquestrador', '--simular', '--ferramenta', 'gemini']).code).toBe(6)
  })

  it('o Claude falso roda de verdade, com sessão, linha de base e fim reconciliado', () => {
    if (process.platform === 'win32') return
    const env = box.installFakeCli(['claude'])
    box.write('.agentis/tarefas/x.md', 'x')
    const result = box.run(['iniciar', 'orquestrador', '--ferramenta', 'claude'], { env })
    expect(result.code).toBe(0)
    expect(box.eventsOf('comecou')).toHaveLength(1)
    expect(box.eventsOf('terminou')).toHaveLength(1)
    const sessions = fs.readdirSync(box.trusted('sessoes'))
    const record = JSON.parse(
      fs.readFileSync(box.trusted('sessoes', sessions[0] ?? '', 'sessao.json'), 'utf8'),
    ) as {
      status: string
      pid: number
    }
    expect(record.status).toBe('encerrada')
    expect(record.pid).toBeGreaterThan(0)
    expect(result.stdout).toContain('Arquivos que você alterou')
  })
})
